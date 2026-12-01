package vn.tibishop.payment.outbox;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class OutboxRepository {

	private final JdbcClient jdbc;

	public OutboxRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Must run in the same transaction as the state change it describes. */
	public void append(UUID eventId, String aggregateId, PaymentEventType type, String payloadJson, Instant now) {
		this.jdbc.sql("""
				INSERT INTO outbox (event_id, aggregate_id, event_type, payload, created_at)
				VALUES (:eventId, :aggregateId, :type, CAST(:payload AS JSONB), :now)""")
			.param("eventId", eventId)
			.param("aggregateId", aggregateId)
			.param("type", type.name())
			.param("payload", payloadJson)
			.param("now", OffsetDateTime.ofInstant(now, ZoneOffset.UTC))
			.update();
	}

	/**
	 * Locks the oldest unpublished messages. {@code SKIP LOCKED} lets several
	 * relay instances work in parallel without publishing the same row twice.
	 */
	public List<OutboxMessage> lockUnpublished(int limit) {
		return this.jdbc.sql("""
				SELECT id, event_id, aggregate_id, event_type, payload::text AS payload
				  FROM outbox
				 WHERE published_at IS NULL
				 ORDER BY id
				 LIMIT :limit
				   FOR UPDATE SKIP LOCKED""")
			.param("limit", limit)
			.query((rs, n) -> new OutboxMessage(rs.getLong("id"), rs.getObject("event_id", UUID.class),
					rs.getString("aggregate_id"), rs.getString("event_type"), rs.getString("payload")))
			.list();
	}

	public void markPublished(List<Long> ids, Instant now) {
		this.jdbc.sql("UPDATE outbox SET published_at = :now WHERE id IN (:ids)")
			.param("now", OffsetDateTime.ofInstant(now, ZoneOffset.UTC))
			.param("ids", ids)
			.update();
	}

}
