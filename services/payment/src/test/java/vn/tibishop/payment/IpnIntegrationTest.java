package vn.tibishop.payment;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import vn.tibishop.payment.domain.PaymentService;
import vn.tibishop.payment.domain.PaymentStatus;
import vn.tibishop.payment.ipn.IpnResponse;
import vn.tibishop.payment.ipn.IpnService;
import vn.tibishop.payment.support.IntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
class IpnIntegrationTest extends IntegrationTest {

	private static final String ORDER = "65f1a2b3c4d5e6f708192a3b";

	private static final long AMOUNT = 250_000;

	@Autowired
	private PaymentService payments;

	@Autowired
	private IpnService ipn;

	@Autowired
	private MockMvc mvc;

	@BeforeEach
	void createPayment() {
		this.payments.create(ORDER, AMOUNT, "203.0.113.9");
	}

	@Test
	void successfulPaymentIsRecordedWithExactlyOneEvent() {
		assertThat(this.ipn.handle(paidIpn(ORDER, AMOUNT))).isEqualTo(IpnResponse.CONFIRMED);

		assertThat(paymentStatus(ORDER)).isEqualTo("SUCCEEDED");
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentSucceeded");
		String payload = this.jdbc.sql("SELECT payload::text FROM outbox").query(String.class).single();
		assertThat(payload).contains("\"orderId\": \"" + ORDER + "\"", "\"amount\": 250000",
				"\"providerTxnNo\": \"14123456\"");
	}

	@Test
	void duplicateIpnIsAcknowledgedWithoutSideEffects() {
		this.ipn.handle(paidIpn(ORDER, AMOUNT));

		assertThat(this.ipn.handle(paidIpn(ORDER, AMOUNT))).isEqualTo(IpnResponse.ALREADY_CONFIRMED);
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentSucceeded");
	}

	@Test
	void concurrentDuplicateIpnsSettleOnce() throws Exception {
		List<Callable<IpnResponse>> calls = IntStream.range(0, 16)
			.<Callable<IpnResponse>>mapToObj((i) -> () -> this.ipn.handle(paidIpn(ORDER, AMOUNT)))
			.toList();
		List<IpnResponse> responses;
		try (ExecutorService pool = Executors.newFixedThreadPool(16)) {
			responses = pool.invokeAll(calls).stream().map(IpnIntegrationTest::join).toList();
		}

		assertThat(responses).containsOnly(IpnResponse.CONFIRMED, IpnResponse.ALREADY_CONFIRMED);
		assertThat(responses).filteredOn(IpnResponse.CONFIRMED::equals).hasSize(1);
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentSucceeded");
	}

	@Test
	void forgedIpnIsRejected() {
		Map<String, String> forged = new java.util.HashMap<>(paidIpn(ORDER, AMOUNT));
		forged.put("vnp_SecureHash", "00".repeat(64));

		assertThat(this.ipn.handle(forged)).isEqualTo(IpnResponse.INVALID_SIGNATURE);
		assertThat(paymentStatus(ORDER)).isEqualTo("PENDING");
		assertThat(outboxTypes(ORDER)).isEmpty();
	}

	@Test
	void wrongAmountIsRejected() {
		assertThat(this.ipn.handle(paidIpn(ORDER, AMOUNT - 1))).isEqualTo(IpnResponse.INVALID_AMOUNT);
		assertThat(paymentStatus(ORDER)).isEqualTo("PENDING");
	}

	@Test
	void unknownOrderIsReported() {
		assertThat(this.ipn.handle(paidIpn("unknownorder1", AMOUNT))).isEqualTo(IpnResponse.ORDER_NOT_FOUND);
	}

	@Test
	void cancelledPaymentFails() {
		assertThat(this.ipn.handle(ipn(ORDER, AMOUNT, "24", "02"))).isEqualTo(IpnResponse.CONFIRMED);

		assertThat(paymentStatus(ORDER)).isEqualTo("FAILED");
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentFailed");
	}

	@Test
	void successArrivingAfterExpiryIsFlaggedForRefund() {
		this.jdbc.sql("UPDATE payments SET status = 'EXPIRED'").update();

		assertThat(this.ipn.handle(paidIpn(ORDER, AMOUNT))).isEqualTo(IpnResponse.CONFIRMED);

		assertThat(paymentStatus(ORDER)).isEqualTo(PaymentStatus.NEEDS_REFUND.name());
		assertThat(outboxTypes(ORDER)).containsExactly("PaymentNeedsRefund");
		assertThat(this.ipn.handle(paidIpn(ORDER, AMOUNT))).isEqualTo(IpnResponse.ALREADY_CONFIRMED);
	}

	@Test
	void ipnEndpointAnswersInVnpayFormat() throws Exception {
		this.mvc.perform(withParams(get("/payments/vnpay/ipn"), paidIpn(ORDER, AMOUNT)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.RspCode").value("00"))
			.andExpect(jsonPath("$.Message").value("Confirm Success"));

		this.mvc.perform(get("/payments/vnpay/ipn").param("vnp_TxnRef", ORDER))
			.andExpect(jsonPath("$.RspCode").value("97"));
	}

	@Test
	void returnPageRedirectsWithoutChangingTheStatus() throws Exception {
		this.mvc.perform(withParams(get("/payments/vnpay/return"), paidIpn(ORDER, AMOUNT)))
			.andExpect(status().isFound())
			.andExpect(header().string("Location",
					"http://localhost:3000/payment/result?orderId=" + ORDER + "&result=success"));
		assertThat(paymentStatus(ORDER)).isEqualTo("PENDING");

		this.mvc.perform(get("/payments/vnpay/return").param("vnp_TxnRef", ORDER))
			.andExpect(header().string("Location", "http://localhost:3000/payment/result?result=invalid"));
	}

	private static MockHttpServletRequestBuilder withParams(MockHttpServletRequestBuilder request,
			Map<String, String> params) {
		params.forEach(request::param);
		return request;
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
