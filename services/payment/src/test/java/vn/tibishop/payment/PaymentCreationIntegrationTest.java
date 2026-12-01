package vn.tibishop.payment;

import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;

import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;
import io.grpc.Status;
import io.grpc.StatusRuntimeException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.grpc.test.autoconfigure.LocalGrpcServerPort;

import vn.tibishop.payment.domain.Payment;
import vn.tibishop.payment.domain.PaymentException;
import vn.tibishop.payment.domain.PaymentService;
import vn.tibishop.payment.grpc.CreatePaymentRequest;
import vn.tibishop.payment.grpc.GetPaymentRequest;
import vn.tibishop.payment.grpc.PaymentServiceGrpc;
import vn.tibishop.payment.support.IntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PaymentCreationIntegrationTest extends IntegrationTest {

	private static final String ORDER = "65f1a2b3c4d5e6f708192a3b";

	@Autowired
	private PaymentService payments;

	@LocalGrpcServerPort
	private int grpcPort;

	private ManagedChannel channel;

	private PaymentServiceGrpc.PaymentServiceBlockingStub grpc;

	@BeforeEach
	void connect() {
		this.channel = ManagedChannelBuilder.forAddress("localhost", this.grpcPort).usePlaintext().build();
		this.grpc = PaymentServiceGrpc.newBlockingStub(this.channel);
	}

	@AfterEach
	void disconnect() {
		this.channel.shutdownNow();
	}

	@Test
	void createsAPendingPaymentWithAVnpayUrlOverGrpc() {
		var payment = this.grpc.createPayment(
				CreatePaymentRequest.newBuilder().setOrderId(ORDER).setAmount(250_000).setClientIp("203.0.113.9").build());

		assertThat(payment.getStatus()).isEqualTo("PENDING");
		assertThat(payment.getAmount()).isEqualTo(250_000);
		assertThat(payment.getPaymentUrl()).contains("vnp_Amount=25000000", "vnp_TxnRef=" + ORDER,
				"vnp_IpAddr=203.0.113.9", "vnp_SecureHash=");
		assertThat(payment.getExpiresAt()).isEqualTo(START.plusSeconds(15 * 60).toEpochMilli());
		assertThat(this.grpc.getPayment(GetPaymentRequest.newBuilder().setOrderId(ORDER).build()))
			.isEqualTo(payment);
	}

	@Test
	void creatingAgainReturnsTheSamePayment() {
		Payment first = this.payments.create(ORDER, 250_000, "203.0.113.9");
		this.clock.advance(java.time.Duration.ofMinutes(1));
		Payment again = this.payments.create(ORDER, 250_000, "198.51.100.1");

		assertThat(again).isEqualTo(first);
	}

	@Test
	void concurrentCreatesForOneOrderMakeOnePayment() throws Exception {
		List<Callable<Payment>> calls = IntStream.range(0, 20)
			.<Callable<Payment>>mapToObj((i) -> () -> this.payments.create(ORDER, 250_000, "203.0.113.9"))
			.toList();
		List<Payment> results;
		try (ExecutorService pool = Executors.newFixedThreadPool(20)) {
			results = pool.invokeAll(calls).stream().map(PaymentCreationIntegrationTest::join).toList();
		}

		assertThat(results).allSatisfy((p) -> assertThat(p).isEqualTo(results.get(0)));
		assertThat(this.jdbc.sql("SELECT count(*) FROM payments").query(Long.class).single()).isOne();
	}

	@Test
	void rejectsADifferentAmountForTheSameOrder() {
		this.payments.create(ORDER, 250_000, "203.0.113.9");

		assertThatThrownBy(() -> this.grpc.createPayment(
				CreatePaymentRequest.newBuilder().setOrderId(ORDER).setAmount(1_000).build()))
			.isInstanceOfSatisfying(StatusRuntimeException.class,
					(ex) -> assertThat(ex.getStatus().getCode()).isEqualTo(Status.Code.FAILED_PRECONDITION));
	}

	@Test
	void validatesInput() {
		assertThatThrownBy(() -> this.payments.create("not-alnum!", 1_000, null)).isInstanceOf(PaymentException.class);
		assertThatThrownBy(() -> this.payments.create(ORDER, 0, null)).isInstanceOf(PaymentException.class);
		assertThatThrownBy(() -> this.payments.create(ORDER, 10_000_000_000L, null))
			.isInstanceOf(PaymentException.class);
		assertThatThrownBy(() -> this.grpc.getPayment(GetPaymentRequest.newBuilder().setOrderId("missing").build()))
			.isInstanceOfSatisfying(StatusRuntimeException.class,
					(ex) -> assertThat(ex.getStatus().getCode()).isEqualTo(Status.Code.NOT_FOUND));
	}

	@Test
	void fallsBackToALocalIpWhenTheClientIpIsUnusable() {
		Payment payment = this.payments.create(ORDER, 1_000, "::1");
		assertThat(payment.paymentUrl()).contains("vnp_IpAddr=127.0.0.1");
	}

	private static <T> T join(Future<T> future) {
		try {
			return future.get();
		}
		catch (Exception ex) {
			throw new IllegalStateException(ex);
		}
	}

}
