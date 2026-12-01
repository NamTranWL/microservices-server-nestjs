package vn.tibishop.payment.support;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.junit.jupiter.api.BeforeEach;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.client.RestClient;

import vn.tibishop.payment.TestcontainersConfiguration;
import vn.tibishop.payment.config.PaymentProperties;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.vnpay.VnpayProvider;
import vn.tibishop.payment.provider.vnpay.VnpaySigner;

/**
 * Boots the whole service against real Postgres and Kafka containers, with
 * the background jobs off (tests run them by hand) and a controllable clock.
 */
@SpringBootTest(properties = { "payment.jobs.enabled=false", "payment.provider=vnpay",
		"payment.vnpay.tmn-code=" + IntegrationTest.TMN_CODE, "payment.vnpay.hash-secret=" + IntegrationTest.SECRET,
		"spring.grpc.server.port=0" })
@Import({ TestcontainersConfiguration.class, IntegrationTest.Fakes.class })
public abstract class IntegrationTest {

	public static final String TMN_CODE = "TESTTMN1";

	public static final String SECRET = "integration-test-secret";

	public static final Instant START = Instant.parse("2026-12-01T03:00:00Z");

	@Autowired
	protected JdbcClient jdbc;

	@Autowired
	protected MutableClock clock;

	@Autowired
	protected FaultInjectingProvider provider;

	@BeforeEach
	void resetState() {
		this.jdbc.sql("TRUNCATE payments, outbox").update();
		this.clock.set(START);
		this.provider.reset();
	}

	/** A VNPay IPN for the order, signed like VNPay signs it. */
	protected static Map<String, String> ipn(String orderId, long amountVnd, String responseCode,
			String transactionStatus) {
		Map<String, String> params = new TreeMap<>();
		params.put("vnp_TmnCode", TMN_CODE);
		params.put("vnp_Amount", Long.toString(amountVnd * 100));
		params.put("vnp_BankCode", "NCB");
		params.put("vnp_OrderInfo", "Thanh toan don hang " + orderId);
		params.put("vnp_PayDate", "20261201101500");
		params.put("vnp_ResponseCode", responseCode);
		params.put("vnp_TransactionNo", "14123456");
		params.put("vnp_TransactionStatus", transactionStatus);
		params.put("vnp_TxnRef", orderId);
		params.put(VnpaySigner.SECURE_HASH, VnpaySigner.sign(SECRET, params));
		return params;
	}

	protected static Map<String, String> paidIpn(String orderId, long amountVnd) {
		return ipn(orderId, amountVnd, "00", "00");
	}

	protected String paymentStatus(String orderId) {
		return this.jdbc.sql("SELECT status FROM payments WHERE order_id = :id")
			.param("id", orderId)
			.query(String.class)
			.single();
	}

	protected List<String> outboxTypes(String orderId) {
		return this.jdbc.sql("SELECT event_type FROM outbox WHERE aggregate_id = :id ORDER BY id")
			.param("id", orderId)
			.query(String.class)
			.list();
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class Fakes {

		@Bean
		@Primary
		MutableClock testClock() {
			return new MutableClock(START);
		}

		@Bean
		@Primary
		FaultInjectingProvider faultInjectingProvider(PaymentProperties props, Clock clock) {
			PaymentProvider vnpay = new VnpayProvider(props.vnpay(), clock, RestClient.create());
			return new FaultInjectingProvider(vnpay);
		}

	}

}
