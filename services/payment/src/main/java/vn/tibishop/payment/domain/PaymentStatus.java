package vn.tibishop.payment.domain;

public enum PaymentStatus {

	/** Waiting for the buyer to pay at the gateway. */
	PENDING,
	SUCCEEDED,
	FAILED,
	/** Not paid before it expired; the order is cancelled. */
	EXPIRED,
	/** The gateway reported success after the payment had already expired or failed. */
	NEEDS_REFUND

}
