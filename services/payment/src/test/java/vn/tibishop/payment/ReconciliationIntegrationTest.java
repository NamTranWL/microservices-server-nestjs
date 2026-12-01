package vn.tibishop.payment;

import java.time.Duration;
import java.util.concurrent.CompletableFuture;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;

import vn.tibishop.payment.domain.PaymentService;
import vn.tibishop.payment.ipn.IpnService;
import vn.tibishop.payment.jobs.ReconciliationJob;
import vn.tibishop.payment.provider.QueryResult;
import vn.tibishop.payment.provider.QueryResult.State;
import vn.tibishop.payment.support.IntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;

class ReconciliationIntegrationTest extends IntegrationTest {

	private static final String ORDER = "65f1a2b3c4d5e6f708192a3b";

	private static final long AMOUNT = 250_000;

	@Autowired
	private PaymentService payments;

	@Autowired
	private ReconciliationJob job;

	@Autowired
	private IpnService ipn;

	@BeforeEach
	void createPayment() {
		this.payments.create(ORDER, AMOUNT, "203.0.113.9");
	}

	@Test
	void leavesFreshPaymentsAlone() {
		this.clock.advance(Duration.ofMinutes(4));

		assertThat(this.job.runOnce()).isZero();
		assertThat(this.provider.queryCount()).isZero();
	}

	@Test
	void settlesAPaymentWhoseIpnWasLost() {
		this.provider.answerQueries((p) -> new QueryResult(State.SUCCEEDED, AMOUNT, "14123456", "00"));
		this.clock.advance(Duration.ofMinutes(6));

		assertThat(this.job.runOnce()).isOne();
		assertThat(paymentStatus(ORDER)).isEqualTo("SUCCEEDED");
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentSucceeded");
	}

	@Test
	void recordsAFailureReportedByTheGateway() {
		this.provider.answerQueries((p) -> new QueryResult(State.FAILED, AMOUNT, "14123456", "02"));
		this.clock.advance(Duration.ofMinutes(6));

		this.job.runOnce();

		assertThat(paymentStatus(ORDER)).isEqualTo("FAILED");
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentFailed");
	}

	@Test
	void expiresAnAbandonedPaymentOnlyAfterTheGracePeriod() {
		this.clock.advance(Duration.ofMinutes(18)); // expired 3 minutes ago, grace is 5
		this.job.runOnce();
		assertThat(paymentStatus(ORDER)).isEqualTo("PENDING");

		this.clock.advance(Duration.ofMinutes(3));
		this.job.runOnce();
		assertThat(paymentStatus(ORDER)).isEqualTo("EXPIRED");
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentExpired");
	}

	@Test
	void neverExpiresWhenTheGatewayCannotBeReached() {
		this.provider.failQueries(new IllegalStateException("read timed out"));
		this.clock.advance(Duration.ofHours(2));

		assertThat(this.job.runOnce()).isZero();
		assertThat(paymentStatus(ORDER)).isEqualTo("PENDING");
		assertThat(outboxTypes(ORDER)).isEmpty();
	}

	@Test
	void ignoresASuccessWithTheWrongAmount() {
		this.provider.answerQueries((p) -> new QueryResult(State.SUCCEEDED, AMOUNT + 1, "14123456", "00"));
		this.clock.advance(Duration.ofMinutes(6));

		this.job.runOnce();

		assertThat(paymentStatus(ORDER)).isEqualTo("PENDING");
	}

	@Test
	void anIpnRacingTheJobProducesOneEvent() {
		this.provider.answerQueries((p) -> new QueryResult(State.SUCCEEDED, AMOUNT, "14123456", "00"));
		this.clock.advance(Duration.ofMinutes(6));

		for (int round = 0; round < 10; round++) {
			CompletableFuture<?> job = CompletableFuture.runAsync(this.job::runOnce);
			CompletableFuture<?> ipn = CompletableFuture.runAsync(() -> this.ipn.handle(paidIpn(ORDER, AMOUNT)));
			CompletableFuture.allOf(job, ipn).join();
		}

		assertThat(paymentStatus(ORDER)).isEqualTo("SUCCEEDED");
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentSucceeded");
	}

}
