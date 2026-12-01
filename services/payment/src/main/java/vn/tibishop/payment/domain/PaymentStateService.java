package vn.tibishop.payment.domain;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import vn.tibishop.payment.outbox.OutboxRepository;
import vn.tibishop.payment.outbox.PaymentEventType;

/**
 * The only place payment status changes. Each change is a compare-and-set on
 * the current status plus an outbox row, in one database transaction: the
 * event is published if and only if the change happened, exactly once.
 */
@Service
public class PaymentStateService {

	private static final Logger log = LoggerFactory.getLogger(PaymentStateService.class);

	public enum Outcome {
		SUCCEEDED, FAILED, EXPIRED
	}

	public enum Result {
		APPLIED, ALREADY_SETTLED
	}

	private final PaymentRepository payments;

	private final OutboxRepository outbox;

	private final JsonMapper json;

	private final Clock clock;

	public PaymentStateService(PaymentRepository payments, OutboxRepository outbox, JsonMapper json, Clock clock) {
		this.payments = payments;
		this.outbox = outbox;
		this.json = json;
		this.clock = clock;
	}

	@Transactional
	public Result settle(Payment payment, Outcome outcome, String txnNo, String responseCode) {
		Instant now = this.clock.instant();
		String orderId = payment.orderId();
		return switch (outcome) {
			case SUCCEEDED -> {
				if (this.payments.transition(orderId, PaymentStatus.PENDING, PaymentStatus.SUCCEEDED, txnNo,
						responseCode, now)) {
					emit(payment, PaymentEventType.PaymentSucceeded, PaymentStatus.SUCCEEDED, txnNo, now);
					yield Result.APPLIED;
				}
				// Paid after we gave up on it: keep the money traceable for a refund.
				for (PaymentStatus closed : new PaymentStatus[] { PaymentStatus.EXPIRED, PaymentStatus.FAILED }) {
					if (this.payments.transition(orderId, closed, PaymentStatus.NEEDS_REFUND, txnNo, responseCode,
							now)) {
						log.warn("Order {} was paid after its payment became {}: needs a refund", orderId, closed);
						emit(payment, PaymentEventType.PaymentNeedsRefund, PaymentStatus.NEEDS_REFUND, txnNo, now);
						yield Result.APPLIED;
					}
				}
				yield Result.ALREADY_SETTLED;
			}
			case FAILED -> apply(payment, PaymentStatus.FAILED, PaymentEventType.PaymentFailed, txnNo,
					responseCode, now);
			case EXPIRED -> apply(payment, PaymentStatus.EXPIRED, PaymentEventType.PaymentExpired, txnNo,
					responseCode, now);
		};
	}

	private Result apply(Payment payment, PaymentStatus to, PaymentEventType type, String txnNo,
			String responseCode, Instant now) {
		if (!this.payments.transition(payment.orderId(), PaymentStatus.PENDING, to, txnNo, responseCode, now)) {
			return Result.ALREADY_SETTLED;
		}
		emit(payment, type, to, txnNo, now);
		return Result.APPLIED;
	}

	private void emit(Payment payment, PaymentEventType type, PaymentStatus status, String txnNo, Instant now) {
		UUID eventId = UUID.randomUUID();
		Map<String, Object> payload = new LinkedHashMap<>();
		payload.put("eventId", eventId.toString());
		payload.put("type", type.name());
		payload.put("orderId", payment.orderId());
		payload.put("amount", payment.amount());
		payload.put("status", status.name());
		payload.put("providerTxnNo", txnNo);
		payload.put("occurredAt", now.toString());
		this.outbox.append(eventId, payment.orderId(), type, this.json.writeValueAsString(payload), now);
	}

}
