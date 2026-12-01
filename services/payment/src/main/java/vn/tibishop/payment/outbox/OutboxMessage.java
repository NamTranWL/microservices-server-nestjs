package vn.tibishop.payment.outbox;

import java.util.UUID;

public record OutboxMessage(long id, UUID eventId, String aggregateId, String eventType, String payload) {
}
