package vn.tibishop.payment.domain;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class PaymentRepository {

	private static final String COLUMNS = """
			id, order_id, amount, status, provider, provider_txn_ref, provider_txn_no,
			provider_response_code, payment_url, expires_at, created_at""";

	private final JdbcClient jdbc;

	public PaymentRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Inserts the payment unless the order already has one; returns whether it was inserted. */
	public boolean insertIfAbsent(NewPayment payment) {
		return this.jdbc.sql("""
				INSERT INTO payments (order_id, amount, status, provider, provider_txn_ref,
				                      payment_url, expires_at, created_at, updated_at)
				VALUES (:orderId, :amount, 'PENDING', :provider, :txnRef,
				        :paymentUrl, :expiresAt, :createdAt, :createdAt)
				ON CONFLICT DO NOTHING""")
			.param("orderId", payment.orderId())
			.param("amount", payment.amount())
			.param("provider", payment.provider())
			.param("txnRef", payment.providerTxnRef())
			.param("paymentUrl", payment.paymentUrl())
			.param("expiresAt", utc(payment.expiresAt()))
			.param("createdAt", utc(payment.createdAt()))
			.update() == 1;
	}

	public Optional<Payment> findByOrderId(String orderId) {
		return this.jdbc.sql("SELECT " + COLUMNS + " FROM payments WHERE order_id = :orderId")
			.param("orderId", orderId)
			.query(PaymentRepository::map)
			.optional();
	}

	public Optional<Payment> findByTxnRef(String txnRef) {
		return this.jdbc.sql("SELECT " + COLUMNS + " FROM payments WHERE provider_txn_ref = :txnRef")
			.param("txnRef", txnRef)
			.query(PaymentRepository::map)
			.optional();
	}

	public List<Payment> findPendingCreatedBefore(Instant before, int limit) {
		return this.jdbc.sql("SELECT " + COLUMNS + """
				 FROM payments
				WHERE status = 'PENDING' AND created_at < :before
				ORDER BY created_at
				LIMIT :limit""")
			.param("before", utc(before))
			.param("limit", limit)
			.query(PaymentRepository::map)
			.list();
	}

	/**
	 * Compare-and-set status change: applies only if the payment is still in
	 * {@code from}, so concurrent callers (duplicate IPNs, the reconciliation
	 * job) cannot both apply a transition.
	 */
	public boolean transition(String orderId, PaymentStatus from, PaymentStatus to, String txnNo,
			String responseCode, Instant now) {
		return this.jdbc.sql("""
				UPDATE payments
				   SET status = :to,
				       provider_txn_no = COALESCE(CAST(:txnNo AS VARCHAR), provider_txn_no),
				       provider_response_code = COALESCE(CAST(:code AS VARCHAR), provider_response_code),
				       updated_at = :now
				 WHERE order_id = :orderId AND status = :from""")
			.param("to", to.name())
			.param("txnNo", txnNo)
			.param("code", responseCode)
			.param("now", utc(now))
			.param("orderId", orderId)
			.param("from", from.name())
			.update() == 1;
	}

	private static Payment map(ResultSet rs, int rowNum) throws SQLException {
		return new Payment(rs.getLong("id"), rs.getString("order_id"), rs.getLong("amount"),
				PaymentStatus.valueOf(rs.getString("status")), rs.getString("provider"),
				rs.getString("provider_txn_ref"), rs.getString("provider_txn_no"),
				rs.getString("provider_response_code"), rs.getString("payment_url"),
				rs.getObject("expires_at", OffsetDateTime.class).toInstant(),
				rs.getObject("created_at", OffsetDateTime.class).toInstant());
	}

	static OffsetDateTime utc(Instant instant) {
		return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
	}

}
