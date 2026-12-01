-- One payment per order. Money is an integer amount of VND.
CREATE TABLE payments (
    id                     BIGSERIAL    PRIMARY KEY,
    order_id               VARCHAR(64)  NOT NULL UNIQUE,
    amount                 BIGINT       NOT NULL CHECK (amount > 0),
    status                 VARCHAR(16)  NOT NULL
        CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'NEEDS_REFUND')),
    provider               VARCHAR(16)  NOT NULL,
    provider_txn_ref       VARCHAR(100) NOT NULL UNIQUE,
    provider_txn_no        VARCHAR(32),
    provider_response_code VARCHAR(8),
    payment_url            TEXT         NOT NULL,
    expires_at             TIMESTAMPTZ  NOT NULL,
    created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Reconciliation scans only pending payments.
CREATE INDEX payments_pending_created_idx ON payments (created_at) WHERE status = 'PENDING';

-- Transactional outbox: written in the same transaction as the payment
-- status change, published to Kafka by OutboxRelay.
CREATE TABLE outbox (
    id           BIGSERIAL    PRIMARY KEY,
    event_id     UUID         NOT NULL UNIQUE,
    aggregate_id VARCHAR(64)  NOT NULL,
    event_type   VARCHAR(32)  NOT NULL,
    payload      JSONB        NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ
);

CREATE INDEX outbox_unpublished_idx ON outbox (id) WHERE published_at IS NULL;
