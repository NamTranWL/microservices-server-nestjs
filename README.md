# TibiShop backend

E-commerce backend built as NestJS microservices behind an API gateway, with a
Spring Boot payment service. Ordering and paying is an orchestrated saga across
the orders, products and payment services: stock is reserved atomically,
payments go through VNPay, and every step is idempotent, so retries, duplicate
callbacks and crashes never double-charge, oversell or lose stock.

- **NestJS 11 / TypeScript 6 / Node 24**: gateway, auth, users, email, products, orders, ratings
- **Spring Boot 4.2 / Java 21**: payment service (VNPay, IPN, reconciliation, transactional outbox)
- **gRPC** between services, **Kafka** for payment events, **MongoDB** and **PostgreSQL**
- Tests run against real MongoDB, PostgreSQL and Kafka (Testcontainers) in CI

## Architecture

```mermaid
flowchart LR
  client([Web client]) -->|HTTP /api| gw[API gateway]
  gw -->|gRPC| auth[auth]
  gw -->|gRPC| users[users]
  gw -->|gRPC| products[products]
  gw -->|gRPC| orders[orders]
  gw -->|gRPC| ratings[ratings]
  users -->|gRPC| email[email]
  orders -->|gRPC: profile, address| users
  orders -->|gRPC: Reserve / Commit / ReleaseStock| products
  orders -->|gRPC: CreatePayment / GetPayment| payment[payment<br/>Spring Boot]
  payment -->|outbox relay| kafka[(Kafka<br/>payment.events)]
  kafka -->|consumer| orders
  client -.->|redirect to pay| vnpay[VNPay]
  vnpay -.->|IPN, signed| payment
  auth & users & products & orders & ratings --- mongo[(MongoDB<br/>replica set)]
  payment --- pg[(PostgreSQL)]
```

| Service     | Port                          | Notes                                        |
| ----------- | ----------------------------- | -------------------------------------------- |
| API gateway | `8080` (HTTP)                 | all client traffic, `/api/*`                 |
| auth        | `50051`                       | JWT                                          |
| users       | `50052`                       | profiles, addresses, shops                   |
| email       | `50053`                       | activation emails                            |
| products    | `50054`                       | catalogue, stock reservations                |
| orders      | `50055`                       | order saga, payment events consumer, sweeper |
| ratings     | `50056`                       |                                              |
| payment     | `50057` (gRPC), `8085` (HTTP) | VNPay IPN/return, mock checkout              |
| Kafka UI    | `8081`                        | `docker compose --profile tools up -d`       |

## Ordering and paying

### Happy path

```mermaid
sequenceDiagram
  autonumber
  actor B as Buyer
  participant GW as Gateway
  participant O as Orders
  participant P as Products
  participant PAY as Payment
  participant V as VNPay
  participant K as Kafka

  B->>GW: POST /orders (Idempotency-Key)
  GW->>O: CreateOrder
  O->>O: insert order PENDING (unique userId + key)
  O->>P: ReserveStock(orderId, items)
  P-->>O: RESERVED
  O->>O: PENDING → STOCK_RESERVED
  O->>PAY: CreatePayment(orderId, amount)
  PAY->>PAY: insert payment PENDING (unique orderId), sign VNPay URL
  PAY-->>O: paymentUrl, expiresAt
  O->>O: STOCK_RESERVED → AWAITING_PAYMENT
  O-->>B: order + paymentUrl
  B->>V: pay
  V->>PAY: IPN (HMAC-SHA512 signed)
  PAY->>PAY: one transaction: PENDING → SUCCEEDED + outbox row
  PAY-->>V: RspCode 00
  V-->>B: redirect to return page (display only)
  PAY->>K: outbox relay publishes PaymentSucceeded (key = orderId)
  K->>O: PaymentSucceeded
  O->>O: one transaction: inbox row + AWAITING_PAYMENT → PAID
  O->>K: commit offset
  O->>P: CommitStock
  B->>GW: GET /orders/:id (poll)
  GW-->>B: PAID
```

### Compensation and recovery

```mermaid
sequenceDiagram
  autonumber
  participant O as Orders
  participant P as Products
  participant PAY as Payment
  participant K as Kafka

  Note over PAY: buyer cancels, card declined, or link expires
  PAY->>PAY: PENDING → FAILED / EXPIRED + outbox row
  PAY->>K: PaymentFailed / PaymentExpired
  K->>O: event
  O->>O: inbox row + AWAITING_PAYMENT → CANCELLED
  O->>P: ReleaseStock (compensation)

  Note over PAY: IPN lost or our server was down
  PAY->>PAY: reconciliation job: querydr at VNPay → settle, or EXPIRED<br/>after expiry + grace (never on an unknown answer)

  Note over O: orders crashed mid-saga, or an event was lost
  O->>O: sweeper (every 30 s)
  O->>PAY: GetPayment for stuck / overdue orders
  O->>P: retry Commit / ReleaseStock until confirmed
```

### What keeps it consistent

| Failure                                                | Mechanism                                                                                                              | Proven by                                                                 |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Double click / client retry on `POST /orders`          | `Idempotency-Key` + unique index `{userId, idempotencyKey}`; a retry resumes the same order                            | 20 concurrent identical requests → 1 order                                |
| Overselling under load                                 | stock taken by one conditional update `stock ≥ qty`, marked per order (no multi-document transactions)                 | 1,000 concurrent orders for 100 units → exactly 100, stock never negative |
| Reserve crashed half way / release arrives mid-reserve | reservation `RESERVING → RESERVED/RELEASED` with compare-and-set; per-order markers make each step apply once          | crash-resume, partial release and injected-interleaving tests             |
| Forged or tampered VNPay callback                      | HMAC-SHA512 over sorted, URL-encoded `vnp_*` params, constant-time compare; amount and merchant checked                | signature vector computed with `openssl`; forged IPN → `97`               |
| Duplicate / concurrent IPNs                            | `UPDATE … WHERE status = 'PENDING'` + outbox row in one transaction                                                    | 16 concurrent IPNs → 1 event                                              |
| Lost IPN, gateway timeout                              | reconciliation job via `querydr`; never expires on an unknown answer                                                   | fault-injecting provider tests                                            |
| Paid after expiry                                      | payment → `NEEDS_REFUND`, order flagged `refundRequired` (never resurrected)                                           | IPN and saga tests                                                        |
| Event published twice / two relays                     | outbox relay locks rows `FOR UPDATE SKIP LOCKED`; consumer dedupes by `eventId`                                        | 4 parallel relays → each event once                                       |
| Crash after DB commit, before Kafka offset commit      | inbox row (`processed_events`) in the same Mongo transaction as the order change; offsets committed by hand afterwards | crash test: new consumer gets the event again, applies nothing            |
| Malformed event                                        | skipped and logged instead of blocking the partition                                                                   | poison-message test                                                       |
| Services down mid-saga                                 | stock kept while payment is unavailable; sweeper resumes, reconciles, and retries stock commits/releases               | 6 sweeper scenarios                                                       |

Every status change in both services is compare-and-set on the current status,
and the order state machine rejects illegal transitions:

```
PENDING → STOCK_RESERVED → AWAITING_PAYMENT → PAID → CONFIRMED → PROCESSING → SHIPPED → DELIVERED
PENDING | STOCK_RESERVED | AWAITING_PAYMENT → CANCELLED
```

## Data model (saga)

```mermaid
erDiagram
  ORDERS ||--o| STOCK_RESERVATIONS : "orderId"
  ORDERS ||--o| PAYMENTS : "order_id"
  ORDERS ||--o{ PROCESSED_EVENTS : "orderId"
  PAYMENTS ||--o{ OUTBOX : "aggregate_id"
  PRODUCTS }o--o{ STOCK_RESERVATIONS : "items / pendingReservations"

  ORDERS {
    ObjectId _id
    ObjectId userId
    string idempotencyKey "unique per user"
    string requestHash
    int totalAmount "VND"
    string status
    string paymentUrl
    date paymentExpiresAt
    string stockSettlement "COMMIT | RELEASE"
    date stockSettledAt
    bool refundRequired
  }
  PROCESSED_EVENTS {
    string _id "eventId"
    string type
    string orderId
  }
  PRODUCTS {
    ObjectId _id
    int price "VND"
    int stock "never negative"
    string_array pendingReservations "order ids holding stock"
  }
  STOCK_RESERVATIONS {
    string orderId "unique"
    array items
    string status "RESERVING | RESERVED | RELEASED | COMMITTED"
    string failureReason
  }
  PAYMENTS {
    bigint id
    varchar order_id "unique"
    bigint amount "VND"
    varchar status "PENDING | SUCCEEDED | FAILED | EXPIRED | NEEDS_REFUND"
    varchar provider_txn_ref "unique"
    varchar provider_txn_no
    text payment_url
    timestamptz expires_at
  }
  OUTBOX {
    bigint id
    uuid event_id "unique"
    varchar aggregate_id "orderId"
    varchar event_type
    jsonb payload
    timestamptz published_at "null until sent"
  }
```

MongoDB collections live in the services that own them (`orders` and
`processed_events` in orders, `products` and `stock_reservations` in products);
`payments` and `outbox` are PostgreSQL tables in the payment service.
Money is always an integer number of VND (`int64` on the wire).

## Running locally

Prerequisites: Node 24, pnpm 11, Docker. Java is optional: the Gradle wrapper
downloads JDK 21 if it is missing.

```bash
pnpm install
cp .env.example .env   # then fill in the values marked below
docker compose up -d   # MongoDB replica set, Kafka (+ payment.events topic), PostgreSQL
pnpm dev               # all NestJS services + the payment service
```

`.env` values you must provide yourself: `JWT_SECRET`, the `MAIL_*` SMTP
account and the `CLOUDINARY_*` keys. Everything for the saga works with the
defaults: `PAYMENT_PROVIDER=mock` serves a local checkout page that behaves
like VNPay (signed redirect, signed IPN), so no merchant account is needed.

To use the VNPay sandbox instead, set `PAYMENT_PROVIDER=vnpay`,
`VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, and point `VNPAY_RETURN_URL` and
the IPN URL registered with VNPay at a public HTTPS address of the payment
service (e.g. through a tunnel). The payment service reads its settings from
environment variables, not from `.env`; `pnpm dev` passes them through only if
you export them (`set -a; source .env; set +a`).

Trying a payment:

1. Register and activate a user, add a default address, and create a product
   (see the endpoints below).
2. `POST /api/orders` with an `Idempotency-Key` header → the response contains
   `paymentUrl`.
3. Open `paymentUrl`, press **Pay** (or **Cancel**).
4. `GET /api/orders/:id` → `PAID` (or `CANCELLED`, with the stock returned).

Kafka UI (`docker compose --profile tools up -d`, port 8081) shows the
`payment.events` messages.

## Tests

```bash
pnpm test:unit              # fast unit tests
pnpm test:int               # integration tests (Docker: MongoDB, Kafka)
pnpm test:ci                # everything, with coverage (what CI runs)
cd services/payment && ./gradlew test   # JUnit 5 + Testcontainers PostgreSQL/Kafka
```

CI (`.github/workflows/ci.yml`) runs lint (type-checked ESLint, no `any`),
format check, type check and all tests for the NestJS apps, and
`./gradlew build --warning-mode fail` for the payment service. The concurrency
and failure tests were checked by mutation: removing a guard (the
`stock ≥ qty` condition, a compare-and-set, the signature check, `SKIP LOCKED`,
the inbox, committing the offset after handling, …) makes them fail.

## HTTP API

Base URL `http://localhost:8080/api`. Frontend-facing changes made for the
payment saga are listed in [API_CHANGES.md](API_CHANGES.md).

- **Auth**: `POST /auth/register`, `POST /auth/login`, `GET /auth/activate?code=…`
- **Users**: `GET /users/profile/my-profile`, `PUT /users/profile`,
  `POST|GET /users/addresses`, `PUT|DELETE /users/addresses/:id`,
  `POST /users/shops`, `GET /users/shops/my-shop`, `GET /users/shops`
- **Products**: `POST /products` (multipart), `GET /products`,
  `GET|PUT|DELETE /products/:id`
- **Orders**: `POST /orders` (`Idempotency-Key` header), `GET /orders/my-orders`,
  `GET /orders/shop`, `GET /orders/:id`, `PUT /orders/:id/status` (shop owner)
- **Ratings**: `POST /ratings` (multipart), `GET /ratings/product/:productId/summary`,
  `GET /ratings/product/:productId`
- **Upload**: `POST /upload/images` (JPEG/PNG/JPG/WEBP, max 10 files)
- **Payment service** (port 8085): `GET /payments/vnpay/ipn` (called by VNPay),
  `GET /payments/vnpay/return` (browser redirect, display only)

## Known limitations

- **Refunds are manual.** A payment that succeeds after its order was
  cancelled is marked `NEEDS_REFUND` / `refundRequired` and logged; there is no
  automatic refund call.
- **VNPay `querydr` response checksum** follows the documentation, which has a
  typo at exactly that spot, and has not yet been checked against a live
  sandbox response. If it is wrong, reconciliation only logs errors and leaves
  payments `PENDING` (it never expires one it cannot verify).
- **At-least-once delivery.** The outbox can publish an event twice if the
  relay crashes between Kafka's acknowledgement and its own commit; the orders
  consumer dedupes by `eventId`. There is no dead-letter topic: malformed
  events are skipped and logged.
- **One shop per order**, VND only, VNPay only.
- **IPN needs a public HTTPS URL**, so real VNPay payments need a tunnel or a
  deployment; the mock provider covers local development.
- The web frontend has not been updated for the new order flow yet.
