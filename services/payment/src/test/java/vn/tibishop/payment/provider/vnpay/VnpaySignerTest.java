package vn.tibishop.payment.provider.vnpay;

import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class VnpaySignerTest {

	private static final Map<String, String> PARAMS = Map.of("vnp_TxnRef", "5", "vnp_Amount", "1806000",
			"vnp_TmnCode", "DEMOV210", "vnp_OrderInfo", "Thanh toan don hang 5", "vnp_Command", "pay");

	@Test
	void canonicalQuerySortsKeysAndEncodesSpacesAsPlus() {
		assertThat(VnpaySigner.canonicalQuery(PARAMS)).isEqualTo(
				"vnp_Amount=1806000&vnp_Command=pay&vnp_OrderInfo=Thanh+toan+don+hang+5&vnp_TmnCode=DEMOV210&vnp_TxnRef=5");
	}

	@Test
	void canonicalQueryLeavesOutHashFieldsEmptyValuesAndForeignParams() {
		Map<String, String> params = new HashMap<>(PARAMS);
		params.put("vnp_SecureHash", "abc");
		params.put("vnp_SecureHashType", "HmacSHA512");
		params.put("vnp_BankCode", "");
		params.put("utm_source", "x");

		assertThat(VnpaySigner.canonicalQuery(params)).isEqualTo(VnpaySigner.canonicalQuery(PARAMS));
	}

	@Test
	void signsWithHmacSha512() {
		// Expected value computed independently:
		// printf '%s' '<canonical query>' | openssl dgst -sha512 -hmac 'SECRETKEY123'
		assertThat(VnpaySigner.sign("SECRETKEY123", PARAMS)).isEqualTo(
				"de9646f65bafa7d514859d929f96e5f7985544ea0a661446de6c12da9b81c51323d116be7464ef2b8ebb92064fe747d5d1c90099d5a5a95844f8118fa91e4bf7");
	}

	@Test
	void verifiesSignatureCaseInsensitively() {
		Map<String, String> params = new HashMap<>(PARAMS);
		params.put("vnp_SecureHash", VnpaySigner.sign("SECRETKEY123", PARAMS).toUpperCase());

		assertThat(VnpaySigner.verify("SECRETKEY123", params)).isTrue();
	}

	@Test
	void rejectsTamperedParamsWrongSecretAndMissingHash() {
		Map<String, String> signed = new HashMap<>(PARAMS);
		signed.put("vnp_SecureHash", VnpaySigner.sign("SECRETKEY123", PARAMS));

		Map<String, String> tampered = new HashMap<>(signed);
		tampered.put("vnp_Amount", "100");

		assertThat(VnpaySigner.verify("SECRETKEY123", tampered)).isFalse();
		assertThat(VnpaySigner.verify("other-secret", signed)).isFalse();
		assertThat(VnpaySigner.verify("SECRETKEY123", PARAMS)).isFalse();
	}

}
