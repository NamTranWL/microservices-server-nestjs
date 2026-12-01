package vn.tibishop.payment.jobs;

import java.time.Clock;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import vn.tibishop.payment.config.PaymentProperties;
import vn.tibishop.payment.domain.Payment;
import vn.tibishop.payment.domain.PaymentRepository;
import vn.tibishop.payment.domain.PaymentStateService;
import vn.tibishop.payment.domain.PaymentStateService.Outcome;
import vn.tibishop.payment.domain.PaymentStateService.Result;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.QueryResult;

/**
 * Settles payments whose IPN never arrived (lost, or our server was down) by
 * asking the gateway, and expires payments the buyer abandoned. Safe to run
 * on several instances: every change goes through compare-and-set.
 */
@Component
public class ReconciliationJob {

	private static final Logger log = LoggerFactory.getLogger(ReconciliationJob.class);

	private static final int BATCH = 100;

	private final PaymentRepository payments;

	private final PaymentProvider provider;

	private final PaymentStateService state;

	private final PaymentProperties props;

	private final Clock clock;

	public ReconciliationJob(PaymentRepository payments, PaymentProvider provider, PaymentStateService state,
			PaymentProperties props, Clock clock) {
		this.payments = payments;
		this.provider = provider;
		this.state = state;
		this.props = props;
		this.clock = clock;
	}

	@Scheduled(fixedDelayString = "${payment.jobs.reconcile-interval}",
			initialDelayString = "${payment.jobs.reconcile-interval}")
	void scheduled() {
		int settled = runOnce();
		if (settled > 0) {
			log.info("Reconciliation settled {} payment(s)", settled);
		}
	}

	/** @return how many payments were settled */
	public int runOnce() {
		Instant now = this.clock.instant();
		int settled = 0;
		for (Payment payment : this.payments
			.findPendingCreatedBefore(now.minus(this.props.jobs().reconcileAfter()), BATCH)) {
			try {
				if (reconcile(payment, now)) {
					settled++;
				}
			}
			catch (RuntimeException ex) {
				// Never expire on an unknown answer: the buyer may have paid.
				log.warn("Could not reconcile payment for order {}: {}", payment.orderId(), ex.getMessage());
			}
		}
		return settled;
	}

	private boolean reconcile(Payment payment, Instant now) {
		QueryResult result = this.provider.queryTransaction(payment);
		Outcome outcome = switch (result.state()) {
			case SUCCEEDED -> {
				if (result.amount() != null && result.amount() != payment.amount()) {
					log.error("Gateway amount {} does not match payment {} for order {}", result.amount(),
							payment.amount(), payment.orderId());
					yield null;
				}
				yield Outcome.SUCCEEDED;
			}
			case FAILED -> Outcome.FAILED;
			case PENDING, NOT_FOUND ->
				now.isAfter(payment.expiresAt().plus(this.props.jobs().expiryGrace())) ? Outcome.EXPIRED : null;
		};
		return outcome != null
				&& this.state.settle(payment, outcome, result.txnNo(), result.responseCode()) == Result.APPLIED;
	}

}
