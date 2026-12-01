package vn.tibishop.payment.domain;

import java.time.Instant;

/** A payment for one order. {@code amount} is an integer amount of VND. */
public record Payment(
		long id,
		String orderId,
		long amount,
		PaymentStatus status,
		String provider,
		String providerTxnRef,
		String providerTxnNo,
		String providerResponseCode,
		String paymentUrl,
		Instant expiresAt,
		Instant createdAt) {
}
