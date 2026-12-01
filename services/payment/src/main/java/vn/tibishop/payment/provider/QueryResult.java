package vn.tibishop.payment.provider;

/**
 * The gateway's view of a transaction.
 * @param amount the amount in VND when known, otherwise {@code null}
 */
public record QueryResult(State state, Long amount, String txnNo, String responseCode) {

	public enum State {
		SUCCEEDED, FAILED,
		/** Known to the gateway but not finished. */
		PENDING,
		/** The gateway has no such transaction: the buyer never paid. */
		NOT_FOUND
	}

	public static QueryResult of(State state) {
		return new QueryResult(state, null, null, null);
	}

}
