package vn.tibishop.payment.provider;

import java.util.Map;

import vn.tibishop.payment.domain.Payment;

/** A payment gateway (VNPay, or the local mock that speaks the same protocol). */
public interface PaymentProvider {

	String name();

	/** The URL the buyer is redirected to in order to pay. */
	String buildPaymentUrl(PaymentRequest request);

	/**
	 * Verifies and parses a gateway callback (IPN or browser return).
	 * @throws InvalidSignatureException if the callback was not signed by the gateway
	 */
	ProviderCallback verifyCallback(Map<String, String> params);

	/** Asks the gateway for the current state of a transaction. */
	QueryResult queryTransaction(Payment payment);

}
