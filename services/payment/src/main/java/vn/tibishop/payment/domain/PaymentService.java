package vn.tibishop.payment.domain;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;

import vn.tibishop.payment.config.PaymentProperties;
import vn.tibishop.payment.domain.PaymentException.Reason;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.PaymentRequest;

@Service
public class PaymentService {

	/** VNPay's vnp_TxnRef is alphanumeric; the order id doubles as the transaction reference. */
	private static final Pattern ORDER_ID = Pattern.compile("[A-Za-z0-9]{1,64}");

	private static final Pattern IP = Pattern.compile("[0-9A-Fa-f:.]{7,45}");

	/** vnp_Amount is the amount x 100 and has at most 12 digits. */
	static final long MAX_AMOUNT = 9_999_999_999L;

	private final PaymentRepository payments;

	private final PaymentProvider provider;

	private final PaymentProperties props;

	private final Clock clock;

	public PaymentService(PaymentRepository payments, PaymentProvider provider, PaymentProperties props,
			Clock clock) {
		this.payments = payments;
		this.provider = provider;
		this.props = props;
		this.clock = clock;
	}

	/**
	 * Creates the payment for an order, or returns the existing one. Safe to
	 * call concurrently and repeatedly: the unique order_id decides the winner.
	 */
	public Payment create(String orderId, long amount, String clientIp) {
		if (orderId == null || !ORDER_ID.matcher(orderId).matches()) {
			throw new PaymentException(Reason.INVALID_ARGUMENT, "orderId must be 1-64 letters or digits");
		}
		if (amount <= 0 || amount > MAX_AMOUNT) {
			throw new PaymentException(Reason.INVALID_ARGUMENT, "amount must be between 1 and " + MAX_AMOUNT);
		}

		var existing = this.payments.findByOrderId(orderId);
		if (existing.isPresent()) {
			return sameAmount(existing.get(), amount);
		}

		Instant now = this.clock.instant().truncatedTo(ChronoUnit.SECONDS);
		Instant expiresAt = now.plus(this.props.ttl());
		String url = this.provider.buildPaymentUrl(new PaymentRequest(orderId, amount,
				"Thanh toan don hang " + orderId, ipOrLocal(clientIp), now, expiresAt));
		this.payments.insertIfAbsent(
				new NewPayment(orderId, amount, this.provider.name(), orderId, url, expiresAt, now));

		Payment payment = this.payments.findByOrderId(orderId)
			.orElseThrow(() -> new IllegalStateException("Payment for order " + orderId + " vanished"));
		return sameAmount(payment, amount);
	}

	public Payment get(String orderId) {
		return this.payments.findByOrderId(orderId == null ? "" : orderId)
			.orElseThrow(() -> new PaymentException(Reason.NOT_FOUND, "No payment for order " + orderId));
	}

	private static Payment sameAmount(Payment payment, long amount) {
		if (payment.amount() != amount) {
			throw new PaymentException(Reason.CONFLICT, "Order " + payment.orderId()
					+ " already has a payment of " + payment.amount() + " VND");
		}
		return payment;
	}

	private static String ipOrLocal(String ip) {
		return (ip != null && IP.matcher(ip).matches()) ? ip : "127.0.0.1";
	}

}
