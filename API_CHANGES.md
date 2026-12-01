# API changes for the frontend

Breaking changes to the HTTP API (`/api/*` on the gateway), newest first.

## Payment saga, phase 4: paying for an order

### `POST /orders` now returns a payment link

A created order is returned as `AWAITING_PAYMENT` with two new fields:

| Field | Type | Meaning |
|---|---|---|
| `paymentUrl` | string | Redirect the buyer here to pay (VNPay, or the local mock checkout). Empty unless the order is `AWAITING_PAYMENT`. |
| `paymentExpiresAt` | number | Epoch milliseconds; the link stops working after this (15 minutes). `0` if there is no payment. |

Checkout flow:

1. `POST /orders` with an `Idempotency-Key` → `window.location = order.paymentUrl`.
2. After paying, the browser comes back to `/payment/result?orderId=…&result=success|failed|invalid`.
   **Do not trust `result`**: it only says what the browser saw.
3. Poll `GET /orders/:id` (e.g. every 2 s) until `status` is `PAID` or
   `CANCELLED`. The order is updated by the server-to-server notification
   from VNPay, which can arrive a few seconds after the redirect.

| Case | Response |
|---|---|
| Out of stock | `409`, order kept as `CANCELLED` |
| Payment refused | `409`, order `CANCELLED`, stock released |
| Payment service temporarily down | `503` — retry `POST /orders` with the **same** `Idempotency-Key`; it continues the same order and returns its `paymentUrl` |
| Buyer cancels or the link expires | order becomes `CANCELLED`, stock released |

The order's `paymentUrl` is also returned by `GET /orders/:id` while it is
awaiting payment, so a refreshed page can send the buyer back to pay.

## Payment saga, phase 1 (branch `feat/payment-saga`)

### `POST /orders` needs an `Idempotency-Key` header

```http
POST /api/orders
Authorization: Bearer <token>
Idempotency-Key: 3f1c8a52-6a4e-4b8e-9a39-0f6f2b7a1d10
Content-Type: application/json

{ "items": [{ "productId": "…", "quantity": 2 }], "paymentMethod": "VNPAY" }
```

- **Required.** Missing or invalid → `400`.
- Value: 1–255 visible ASCII characters. Use `crypto.randomUUID()`.
- Generate **one key per checkout attempt** and reuse it for every retry of
  that attempt (double click, network timeout, page refresh). A new key means
  a new order.
- Same key + same body → returns the order created the first time (same
  `id`), even if the first request is still in progress.
- Same key + different body (items or payment method) → `400`.
- CORS now allows the `Idempotency-Key` header.

### Money is a whole number of VND

| Field | Before | Now |
|---|---|---|
| `product.price` | number, could be fractional | integer VND |
| `order.totalAmount` | number, could be fractional | integer VND |
| `order.items[].price` | number, could be fractional | integer VND (rounded half-up after discount) |
| `order.items[].originalPrice` | number | integer VND |
| `order.items[].discount` | percent | unchanged (percent, 0–100) |

- Creating or updating a product with a fractional `price` → `400`.
- `minPrice` / `maxPrice` query params are rounded outward to whole VND.
- Display: `new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount)`.

### Order statuses

```
PENDING → STOCK_RESERVED → AWAITING_PAYMENT → PAID → CONFIRMED → PROCESSING → SHIPPED → DELIVERED
PENDING | STOCK_RESERVED | AWAITING_PAYMENT → CANCELLED
```

- Removed: `NOT_PAID` (now `AWAITING_PAYMENT`).
- Added: `STOCK_RESERVED`, `AWAITING_PAYMENT`, `PAID`.
- A newly created order is returned as `AWAITING_PAYMENT` (see phase 4).
- If stock cannot be reserved, `POST /orders` returns `409` and the order is
  kept as `CANCELLED`.

### `PUT /orders/:id/status` (shop owner) follows the state machine

The shop owner can only move a paid order forward one step:
`PAID → CONFIRMED → PROCESSING → SHIPPED → DELIVERED`.

| Case | Response |
|---|---|
| Not the order's shop owner | `403` |
| Unknown status (e.g. `NOT_PAID`) | `400` |
| Step not allowed (skipping, going back, unpaid order) | `409` |
| Someone else changed the status at the same moment | `409` — reload and retry |

### Payment methods

`paymentMethod` accepts only `VNPAY`. `CASH` and `CRYPTO` were removed.

### Error status codes

gRPC `FAILED_PRECONDITION` used to surface as `410 Gone`. It is now
`409 Conflict` (e.g. out of stock, invalid status change, no default address).
Concurrent-update conflicts are also `409`.

### `GET /orders/:id` checks ownership

Only the buyer, the shop owner of the order, or an admin can read it. Others
get `403` (previously any logged-in user could read any order).
