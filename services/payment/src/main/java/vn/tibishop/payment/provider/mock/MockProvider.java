package vn.tibishop.payment.provider.mock;

import java.time.Clock;

import org.springframework.web.client.RestClient;

import vn.tibishop.payment.config.PaymentProperties.Gateway;
import vn.tibishop.payment.domain.Payment;
import vn.tibishop.payment.provider.QueryResult;
import vn.tibishop.payment.provider.vnpay.VnpayProvider;

/**
 * Local stand-in for VNPay that speaks the same signed protocol, so the whole
 * flow (redirect, IPN, return page) runs without a merchant account. The
 * buyer pays on {@code /payments/mock/checkout} instead of the VNPay site.
 */
public class MockProvider extends VnpayProvider {

	public MockProvider(Gateway gateway, Clock clock) {
		super(gateway, clock, RestClient.create());
	}

	@Override
	public String name() {
		return "mock";
	}

	public Gateway gateway() {
		return this.gateway;
	}

	/** The mock only learns about payments through its checkout page, which sends the IPN itself. */
	@Override
	public QueryResult queryTransaction(Payment payment) {
		return QueryResult.of(QueryResult.State.NOT_FOUND);
	}

}
