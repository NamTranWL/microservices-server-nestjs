package vn.tibishop.payment.ipn;

import com.fasterxml.jackson.annotation.JsonProperty;

/** The JSON body VNPay expects back from the IPN URL. */
public record IpnResponse(@JsonProperty("RspCode") String rspCode, @JsonProperty("Message") String message) {

	/** Codes 00 and 02 stop VNPay; the others make it retry the IPN. */
	public static final IpnResponse CONFIRMED = new IpnResponse("00", "Confirm Success");

	public static final IpnResponse ORDER_NOT_FOUND = new IpnResponse("01", "Order not found");

	public static final IpnResponse ALREADY_CONFIRMED = new IpnResponse("02", "Order already confirmed");

	public static final IpnResponse INVALID_AMOUNT = new IpnResponse("04", "invalid amount");

	public static final IpnResponse INVALID_SIGNATURE = new IpnResponse("97", "Invalid signature");

	public static final IpnResponse UNKNOWN_ERROR = new IpnResponse("99", "Unknow error");

}
