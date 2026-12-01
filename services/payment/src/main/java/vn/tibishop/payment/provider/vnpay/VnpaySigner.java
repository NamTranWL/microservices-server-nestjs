package vn.tibishop.payment.provider.vnpay;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * VNPay 2.1.0 signing: HMAC-SHA512 (lowercase hex) over the {@code vnp_*}
 * parameters sorted by name, joined as {@code name=urlencoded(value)} with
 * {@code &}. Empty values and the hash fields themselves are left out.
 */
public final class VnpaySigner {

	public static final String SECURE_HASH = "vnp_SecureHash";

	public static final String SECURE_HASH_TYPE = "vnp_SecureHashType";

	/** VNPay dates are yyyyMMddHHmmss in Vietnam time (GMT+7). */
	public static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyyMMddHHmmss")
		.withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

	private VnpaySigner() {
	}

	/** The canonical string that is signed; it is also the query string sent to VNPay. */
	public static String canonicalQuery(Map<String, String> params) {
		return new TreeMap<>(params).entrySet()
			.stream()
			.filter((e) -> e.getKey().startsWith("vnp_"))
			.filter((e) -> !SECURE_HASH.equals(e.getKey()) && !SECURE_HASH_TYPE.equals(e.getKey()))
			.filter((e) -> e.getValue() != null && !e.getValue().isEmpty())
			.map((e) -> e.getKey() + "=" + URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8))
			.collect(Collectors.joining("&"));
	}

	public static String sign(String secret, Map<String, String> params) {
		return hmacSha512(secret, canonicalQuery(params));
	}

	/** Constant-time check of {@code vnp_SecureHash} against the other parameters. */
	public static boolean verify(String secret, Map<String, String> params) {
		return constantTimeEquals(sign(secret, params), params.get(SECURE_HASH));
	}

	public static String hmacSha512(String secret, String data) {
		try {
			Mac mac = Mac.getInstance("HmacSHA512");
			mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA512"));
			return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("HmacSHA512 is not available", ex);
		}
	}

	/** Compares hex digests in constant time, ignoring case. */
	public static boolean constantTimeEquals(String expected, String given) {
		return given != null && !given.isEmpty() && MessageDigest.isEqual(
				expected.getBytes(StandardCharsets.US_ASCII),
				given.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.US_ASCII));
	}

}
