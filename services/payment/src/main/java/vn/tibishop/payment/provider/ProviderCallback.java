package vn.tibishop.payment.provider;

/**
 * A verified gateway callback.
 * @param amount the paid amount in VND, or -1 if the gateway sent a fractional amount
 */
public record ProviderCallback(String txnRef, long amount, boolean success, String txnNo, String responseCode) {
}
