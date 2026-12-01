package vn.tibishop.payment.provider.vnpay;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;

import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import vn.tibishop.payment.config.PaymentProperties.Gateway;
import vn.tibishop.payment.domain.Payment;
import vn.tibishop.payment.provider.InvalidSignatureException;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.PaymentRequest;
import vn.tibishop.payment.provider.ProviderCallback;
import vn.tibishop.payment.provider.QueryResult;
import vn.tibishop.payment.provider.QueryResult.State;

/** VNPay payment gateway, API version 2.1.0. */
public class VnpayProvider implements PaymentProvider {

	private static final Logger log = LoggerFactory.getLogger(VnpayProvider.class);

	static final String VERSION = "2.1.0";

	/** The IP VNPay sees for server-to-server calls; VNPay only uses it for logging. */
	private static final String SERVER_IP = "127.0.0.1";

	protected final Gateway gateway;

	protected final Clock clock;

	private final RestClient http;

	public VnpayProvider(Gateway gateway, Clock clock, RestClient http) {
		this.gateway = gateway;
		this.clock = clock;
		this.http = http;
	}

	@Override
	public String name() {
		return "vnpay";
	}

	@Override
	public String buildPaymentUrl(PaymentRequest request) {
		Map<String, String> params = new TreeMap<>();
		params.put("vnp_Version", VERSION);
		params.put("vnp_Command", "pay");
		params.put("vnp_TmnCode", this.gateway.tmnCode());
		params.put("vnp_Amount", Long.toString(Math.multiplyExact(request.amount(), 100L)));
		params.put("vnp_CurrCode", "VND");
		params.put("vnp_TxnRef", request.txnRef());
		params.put("vnp_OrderInfo", request.orderInfo());
		params.put("vnp_OrderType", "other");
		params.put("vnp_Locale", "vn");
		params.put("vnp_ReturnUrl", this.gateway.returnUrl());
		params.put("vnp_IpAddr", request.clientIp());
		params.put("vnp_CreateDate", VnpaySigner.DATE.format(request.createdAt()));
		params.put("vnp_ExpireDate", VnpaySigner.DATE.format(request.expiresAt()));

		String query = VnpaySigner.canonicalQuery(params);
		String hash = VnpaySigner.hmacSha512(this.gateway.hashSecret(), query);
		return this.gateway.payUrl() + "?" + query + "&" + VnpaySigner.SECURE_HASH + "=" + hash;
	}

	@Override
	public ProviderCallback verifyCallback(Map<String, String> params) {
		if (!VnpaySigner.verify(this.gateway.hashSecret(), params)) {
			throw new InvalidSignatureException("Invalid vnp_SecureHash");
		}
		if (!this.gateway.tmnCode().equals(params.get("vnp_TmnCode"))) {
			throw new InvalidSignatureException("Callback for another merchant");
		}
		long minor = Long.parseLong(required(params, "vnp_Amount"));
		long amount = (minor % 100 == 0) ? minor / 100 : -1;
		String responseCode = params.get("vnp_ResponseCode");
		boolean success = "00".equals(responseCode) && "00".equals(params.get("vnp_TransactionStatus"));
		return new ProviderCallback(required(params, "vnp_TxnRef"), amount, success,
				params.get("vnp_TransactionNo"), responseCode);
	}

	@Override
	public QueryResult queryTransaction(Payment payment) {
		String requestId = UUID.randomUUID().toString().replace("-", "");
		String transactionDate = VnpaySigner.DATE.format(payment.createdAt());
		String createDate = VnpaySigner.DATE.format(this.clock.instant());
		String orderInfo = "Truy van giao dich " + payment.providerTxnRef();

		Map<String, String> body = new LinkedHashMap<>();
		body.put("vnp_RequestId", requestId);
		body.put("vnp_Version", VERSION);
		body.put("vnp_Command", "querydr");
		body.put("vnp_TmnCode", this.gateway.tmnCode());
		body.put("vnp_TxnRef", payment.providerTxnRef());
		body.put("vnp_OrderInfo", orderInfo);
		body.put("vnp_TransactionDate", transactionDate);
		body.put("vnp_CreateDate", createDate);
		body.put("vnp_IpAddr", SERVER_IP);
		body.put(VnpaySigner.SECURE_HASH, VnpaySigner.hmacSha512(this.gateway.hashSecret(),
				querydrRequestData(requestId, this.gateway.tmnCode(), payment.providerTxnRef(), transactionDate,
						createDate, SERVER_IP, orderInfo)));

		JsonNode response = this.http.post()
			.uri(this.gateway.apiUrl())
			.contentType(MediaType.APPLICATION_JSON)
			.body(body)
			.retrieve()
			.body(JsonNode.class);
		if (response == null) {
			throw new IllegalStateException("Empty querydr response");
		}
		return parseQuerydrResponse(response, this.gateway.hashSecret());
	}

	/** Checksum input of a querydr request: fixed field order joined by '|'. */
	static String querydrRequestData(String requestId, String tmnCode, String txnRef, String transactionDate,
			String createDate, String ipAddr, String orderInfo) {
		return String.join("|", requestId, VERSION, "querydr", tmnCode, txnRef, transactionDate, createDate, ipAddr,
				orderInfo);
	}

	static QueryResult parseQuerydrResponse(JsonNode response, String secret) {
		String responseCode = text(response, "vnp_ResponseCode");
		String data = String.join("|", text(response, "vnp_ResponseId"), text(response, "vnp_Command"),
				responseCode, text(response, "vnp_Message"), text(response, "vnp_TmnCode"),
				text(response, "vnp_TxnRef"), text(response, "vnp_Amount"), text(response, "vnp_BankCode"),
				text(response, "vnp_PayDate"), text(response, "vnp_TransactionNo"),
				text(response, "vnp_TransactionType"), text(response, "vnp_TransactionStatus"),
				text(response, "vnp_OrderInfo"), text(response, "vnp_PromotionCode"),
				text(response, "vnp_PromotionAmount"));
		if (!VnpaySigner.constantTimeEquals(VnpaySigner.hmacSha512(secret, data),
				text(response, VnpaySigner.SECURE_HASH))) {
			throw new IllegalStateException("Invalid querydr response checksum (code " + responseCode + ")");
		}

		if ("91".equals(responseCode)) {
			return QueryResult.of(State.NOT_FOUND);
		}
		if (!"00".equals(responseCode)) {
			throw new IllegalStateException("querydr failed with code " + responseCode);
		}

		String status = text(response, "vnp_TransactionStatus");
		String txnNo = text(response, "vnp_TransactionNo");
		String minor = text(response, "vnp_Amount");
		Long amount = minor.isEmpty() ? null : Long.parseLong(minor) / 100;
		State state = switch (status) {
			case "00" -> State.SUCCEEDED;
			case "02" -> State.FAILED;
			case "01" -> State.PENDING;
			default -> {
				// 04 reversed, 05/06 refunding, 07 suspected fraud, 09 refund rejected
				log.warn("VNPay transaction {} has status {}: needs manual review", text(response, "vnp_TxnRef"),
						status);
				yield State.PENDING;
			}
		};
		return new QueryResult(state, amount, txnNo, status);
	}

	private static String text(JsonNode node, String field) {
		JsonNode value = node.get(field);
		return (value == null || value.isNull()) ? "" : value.asString();
	}

	private static String required(Map<String, String> params, String name) {
		String value = params.get(name);
		if (value == null || value.isEmpty()) {
			throw new IllegalArgumentException("Missing " + name);
		}
		return value;
	}

}
