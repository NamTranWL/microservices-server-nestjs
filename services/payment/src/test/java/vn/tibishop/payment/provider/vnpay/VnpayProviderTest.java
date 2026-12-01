package vn.tibishop.payment.provider.vnpay;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.web.client.RestClient;

import vn.tibishop.payment.config.PaymentProperties.Gateway;
import vn.tibishop.payment.provider.InvalidSignatureException;
import vn.tibishop.payment.provider.PaymentRequest;
import vn.tibishop.payment.provider.ProviderCallback;
import vn.tibishop.payment.provider.QueryResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class VnpayProviderTest {

	private static final String SECRET = "unit-secret";

	private static final Instant CREATED = Instant.parse("2026-12-01T03:00:00Z");

	private final VnpayProvider provider = new VnpayProvider(
			new Gateway("TMN00001", SECRET, "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html", "http://unused",
					"https://api.example.test/payments/vnpay/return"),
			Clock.fixed(CREATED, ZoneOffset.UTC), RestClient.create());

	@Test
	void buildsASignedPaymentUrlInVnpayFormat() {
		String url = this.provider.buildPaymentUrl(new PaymentRequest("abc123", 150_000, "Thanh toan don hang abc123",
				"203.0.113.9", CREATED, CREATED.plusSeconds(900)));

		assertThat(url).startsWith("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?");
		Map<String, String> params = parseQuery(url.substring(url.indexOf('?') + 1));
		assertThat(params).containsEntry("vnp_Version", "2.1.0")
			.containsEntry("vnp_Command", "pay")
			.containsEntry("vnp_Amount", "15000000") // VND x 100
			.containsEntry("vnp_CurrCode", "VND")
			.containsEntry("vnp_TxnRef", "abc123")
			.containsEntry("vnp_CreateDate", "20261201100000") // GMT+7
			.containsEntry("vnp_ExpireDate", "20261201101500")
			.containsEntry("vnp_IpAddr", "203.0.113.9")
			.containsEntry("vnp_ReturnUrl", "https://api.example.test/payments/vnpay/return")
			.doesNotContainKey("vnp_SecureHashType");
		assertThat(VnpaySigner.verify(SECRET, params)).isTrue();
	}

	@Test
	void callbackIsSuccessfulOnlyWhenBothCodesAre00() {
		assertThat(this.provider.verifyCallback(callback("00", "00", "15000000")).success()).isTrue();
		assertThat(this.provider.verifyCallback(callback("00", "02", "15000000")).success()).isFalse();
		assertThat(this.provider.verifyCallback(callback("24", "02", "15000000")).success()).isFalse();
	}

	@Test
	void callbackAmountIsConvertedBackToVnd() {
		ProviderCallback callback = this.provider.verifyCallback(callback("00", "00", "15000000"));
		assertThat(callback.amount()).isEqualTo(150_000);
		assertThat(callback.txnRef()).isEqualTo("abc123");
		assertThat(this.provider.verifyCallback(callback("00", "00", "15000050")).amount()).isEqualTo(-1);
	}

	@Test
	void rejectsCallbacksWithABadSignatureOrForAnotherMerchant() {
		Map<String, String> tampered = new HashMap<>(callback("00", "00", "15000000"));
		tampered.put("vnp_Amount", "100");
		assertThatThrownBy(() -> this.provider.verifyCallback(tampered))
			.isInstanceOf(InvalidSignatureException.class);

		Map<String, String> otherMerchant = new HashMap<>(callback("00", "00", "15000000"));
		otherMerchant.put("vnp_TmnCode", "OTHER001");
		otherMerchant.put(VnpaySigner.SECURE_HASH, VnpaySigner.sign(SECRET, otherMerchant));
		assertThatThrownBy(() -> this.provider.verifyCallback(otherMerchant))
			.isInstanceOf(InvalidSignatureException.class);
	}

	@Test
	void querydrChecksumUsesTheDocumentedFieldOrder() {
		assertThat(VnpayProvider.querydrRequestData("req1", "TMN00001", "abc123", "20261201100000",
				"20261201103000", "127.0.0.1", "Truy van"))
			.isEqualTo("req1|2.1.0|querydr|TMN00001|abc123|20261201100000|20261201103000|127.0.0.1|Truy van");
	}

	@Test
	void parsesSignedQuerydrResponses() {
		assertThat(VnpayProvider.parseQuerydrResponse(querydrResponse("00", "00"), SECRET))
			.isEqualTo(new QueryResult(QueryResult.State.SUCCEEDED, 150_000L, "14123456", "00"));
		assertThat(VnpayProvider.parseQuerydrResponse(querydrResponse("00", "02"), SECRET).state())
			.isEqualTo(QueryResult.State.FAILED);
		assertThat(VnpayProvider.parseQuerydrResponse(querydrResponse("00", "01"), SECRET).state())
			.isEqualTo(QueryResult.State.PENDING);
		assertThat(VnpayProvider.parseQuerydrResponse(querydrResponse("91", ""), SECRET).state())
			.isEqualTo(QueryResult.State.NOT_FOUND);
	}

	@Test
	void rejectsQuerydrResponsesWithABadChecksumOrAnErrorCode() {
		assertThatThrownBy(() -> VnpayProvider.parseQuerydrResponse(querydrResponse("00", "00"), "wrong"))
			.isInstanceOf(IllegalStateException.class)
			.hasMessageContaining("checksum");
		assertThatThrownBy(() -> VnpayProvider.parseQuerydrResponse(querydrResponse("94", ""), SECRET))
			.isInstanceOf(IllegalStateException.class);
	}

	private static Map<String, String> callback(String responseCode, String transactionStatus, String amount) {
		Map<String, String> params = new HashMap<>();
		params.put("vnp_TmnCode", "TMN00001");
		params.put("vnp_Amount", amount);
		params.put("vnp_TxnRef", "abc123");
		params.put("vnp_OrderInfo", "Thanh toan don hang abc123");
		params.put("vnp_ResponseCode", responseCode);
		params.put("vnp_TransactionStatus", transactionStatus);
		params.put("vnp_TransactionNo", "14123456");
		params.put(VnpaySigner.SECURE_HASH, VnpaySigner.sign(SECRET, params));
		return params;
	}

	private static JsonNode querydrResponse(String responseCode, String transactionStatus) {
		Map<String, String> fields = new LinkedHashMap<>();
		fields.put("vnp_ResponseId", "resp1");
		fields.put("vnp_Command", "querydr");
		fields.put("vnp_ResponseCode", responseCode);
		fields.put("vnp_Message", "QueryDR Success");
		fields.put("vnp_TmnCode", "TMN00001");
		fields.put("vnp_TxnRef", "abc123");
		fields.put("vnp_Amount", "15000000");
		fields.put("vnp_BankCode", "NCB");
		fields.put("vnp_PayDate", "20261201101500");
		fields.put("vnp_TransactionNo", "14123456");
		fields.put("vnp_TransactionType", "01");
		fields.put("vnp_TransactionStatus", transactionStatus);
		fields.put("vnp_OrderInfo", "Truy van giao dich abc123");
		fields.put("vnp_PromotionCode", "");
		fields.put("vnp_PromotionAmount", "");
		fields.put(VnpaySigner.SECURE_HASH,
				VnpaySigner.hmacSha512(SECRET, String.join("|", fields.values())));
		return JsonMapper.builder().build().valueToTree(fields);
	}

	private static Map<String, String> parseQuery(String query) {
		Map<String, String> params = new HashMap<>();
		for (String pair : query.split("&")) {
			int eq = pair.indexOf('=');
			params.put(pair.substring(0, eq), URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
		}
		return params;
	}

}
