package vn.tibishop.payment.provider;

import java.time.Instant;

public record PaymentRequest(String txnRef, long amount, String orderInfo, String clientIp, Instant createdAt,
		Instant expiresAt) {
}
