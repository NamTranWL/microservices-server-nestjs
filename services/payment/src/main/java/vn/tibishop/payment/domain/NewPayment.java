package vn.tibishop.payment.domain;

import java.time.Instant;

public record NewPayment(
		String orderId,
		long amount,
		String provider,
		String providerTxnRef,
		String paymentUrl,
		Instant expiresAt,
		Instant createdAt) {
}
