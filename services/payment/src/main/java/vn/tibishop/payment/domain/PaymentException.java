package vn.tibishop.payment.domain;

/** A request the payment service refuses; mapped to a gRPC status by the API layer. */
public class PaymentException extends RuntimeException {

	private static final long serialVersionUID = 1L;

	public enum Reason {
		INVALID_ARGUMENT, NOT_FOUND, CONFLICT
	}

	private final Reason reason;

	public PaymentException(Reason reason, String message) {
		super(message);
		this.reason = reason;
	}

	public Reason reason() {
		return this.reason;
	}

}
