package vn.tibishop.payment.outbox;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.apache.kafka.clients.producer.ProducerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import vn.tibishop.payment.config.PaymentProperties;

/**
 * Publishes outbox rows to Kafka (key = orderId, so one order's events stay
 * in order) and marks them published in the same transaction that locked
 * them. Delivery is at-least-once: a crash after Kafka acknowledged but
 * before the commit re-sends the batch, so consumers dedupe by eventId.
 */
@Component
public class OutboxRelay {

	private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);

	static final int BATCH = 100;

	private static final long SEND_TIMEOUT_SECONDS = 15;

	private final OutboxRepository outbox;

	private final KafkaTemplate<String, String> kafka;

	private final TransactionTemplate tx;

	private final PaymentProperties props;

	private final Clock clock;

	public OutboxRelay(OutboxRepository outbox, KafkaTemplate<String, String> kafka, TransactionTemplate tx,
			PaymentProperties props, Clock clock) {
		this.outbox = outbox;
		this.kafka = kafka;
		this.tx = tx;
		this.props = props;
		this.clock = clock;
	}

	@Scheduled(fixedDelayString = "${payment.jobs.relay-interval}")
	void scheduled() {
		try {
			while (publishBatch() == BATCH) {
				// keep draining while full batches come back
			}
		}
		catch (RuntimeException ex) {
			log.warn("Outbox relay failed, will retry: {}", ex.getMessage());
		}
	}

	/** @return how many events were published */
	public int publishBatch() {
		Integer published = this.tx.execute((status) -> {
			List<OutboxMessage> batch = this.outbox.lockUnpublished(BATCH);
			if (batch.isEmpty()) {
				return 0;
			}
			List<CompletableFuture<SendResult<String, String>>> sends = new ArrayList<>(batch.size());
			for (OutboxMessage message : batch) {
				ProducerRecord<String, String> record = new ProducerRecord<>(this.props.eventsTopic(),
						message.aggregateId(), message.payload());
				record.headers()
					.add("eventId", message.eventId().toString().getBytes(StandardCharsets.UTF_8))
					.add("eventType", message.eventType().getBytes(StandardCharsets.UTF_8));
				sends.add(this.kafka.send(record));
			}
			for (CompletableFuture<SendResult<String, String>> send : sends) {
				await(send);
			}
			this.outbox.markPublished(batch.stream().map(OutboxMessage::id).toList(), this.clock.instant());
			return batch.size();
		});
		return (published != null) ? published : 0;
	}

	private static void await(CompletableFuture<SendResult<String, String>> send) {
		try {
			send.get(SEND_TIMEOUT_SECONDS, TimeUnit.SECONDS);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("Interrupted while publishing", ex);
		}
		catch (ExecutionException | TimeoutException ex) {
			throw new IllegalStateException("Kafka publish failed", ex);
		}
	}

}
