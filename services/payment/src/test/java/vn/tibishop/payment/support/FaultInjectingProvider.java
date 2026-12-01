package vn.tibishop.payment.support;

import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

import vn.tibishop.payment.domain.Payment;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.PaymentRequest;
import vn.tibishop.payment.provider.ProviderCallback;
import vn.tibishop.payment.provider.QueryResult;

/**
 * Real VNPay signing and verification, with a scriptable gateway query so
 * tests can simulate lost IPNs, gateway timeouts and late answers.
 */
public class FaultInjectingProvider implements PaymentProvider {

	private final PaymentProvider delegate;

	private final AtomicInteger queries = new AtomicInteger();

	private volatile Function<Payment, QueryResult> queryAnswer;

	public FaultInjectingProvider(PaymentProvider delegate) {
		this.delegate = delegate;
		reset();
	}

	public final void reset() {
		this.queries.set(0);
		this.queryAnswer = (payment) -> QueryResult.of(QueryResult.State.NOT_FOUND);
	}

	public void answerQueries(Function<Payment, QueryResult> answer) {
		this.queryAnswer = answer;
	}

	public void failQueries(RuntimeException error) {
		this.queryAnswer = (payment) -> {
			throw error;
		};
	}

	public int queryCount() {
		return this.queries.get();
	}

	@Override
	public String name() {
		return this.delegate.name();
	}

	@Override
	public String buildPaymentUrl(PaymentRequest request) {
		return this.delegate.buildPaymentUrl(request);
	}

	@Override
	public ProviderCallback verifyCallback(Map<String, String> params) {
		return this.delegate.verifyCallback(params);
	}

	@Override
	public QueryResult queryTransaction(Payment payment) {
		this.queries.incrementAndGet();
		return this.queryAnswer.apply(payment);
	}

}
