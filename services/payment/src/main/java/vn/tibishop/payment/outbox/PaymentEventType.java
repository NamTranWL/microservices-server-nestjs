package vn.tibishop.payment.outbox;

/** Event types published on the payment events topic (consumed by the orders saga). */
public enum PaymentEventType {

	PaymentSucceeded, PaymentFailed, PaymentExpired, PaymentNeedsRefund

}
