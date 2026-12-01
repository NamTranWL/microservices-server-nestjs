package vn.tibishop.payment.ipn;

import java.util.Map;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.stereotype.Service;

import vn.tibishop.payment.domain.Payment;
import vn.tibishop.payment.domain.PaymentRepository;
import vn.tibishop.payment.domain.PaymentStateService;
import vn.tibishop.payment.domain.PaymentStateService.Outcome;
import vn.tibishop.payment.domain.PaymentStateService.Result;
import vn.tibishop.payment.domain.PaymentStatus;
import vn.tibishop.payment.provider.InvalidSignatureException;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.ProviderCallback;

/**
 * Handles the gateway's server-to-server payment notification (IPN), in the
 * order VNPay specifies: signature, order, amount, then status. Duplicate
 * notifications are answered "already confirmed" without side effects.
 */
@Service
public class IpnService {

	private static final Logger log = LoggerFactory.getLogger(IpnService.class);

	private final PaymentProvider provider;

	private final PaymentRepository payments;

	private final PaymentStateService state;

	public IpnService(PaymentProvider provider, PaymentRepository payments, PaymentStateService state) {
		this.provider = provider;
		this.payments = payments;
		this.state = state;
	}

	public IpnResponse handle(Map<String, String> params) {
		try {
			return process(params);
		}
		catch (InvalidSignatureException ex) {
			log.warn("Rejected IPN: {}", ex.getMessage());
			return IpnResponse.INVALID_SIGNATURE;
		}
		catch (RuntimeException ex) {
			log.error("IPN failed for txnRef {}", params.get("vnp_TxnRef"), ex);
			return IpnResponse.UNKNOWN_ERROR;
		}
	}

	private IpnResponse process(Map<String, String> params) {
		ProviderCallback callback = this.provider.verifyCallback(params);

		Optional<Payment> found = this.payments.findByTxnRef(callback.txnRef());
		if (found.isEmpty()) {
			return IpnResponse.ORDER_NOT_FOUND;
		}
		Payment payment = found.get();

		if (callback.amount() != payment.amount()) {
			log.warn("IPN amount {} does not match payment {} for order {}", callback.amount(), payment.amount(),
					payment.orderId());
			return IpnResponse.INVALID_AMOUNT;
		}

		boolean lateSuccess = callback.success()
				&& (payment.status() == PaymentStatus.EXPIRED || payment.status() == PaymentStatus.FAILED);
		if (payment.status() != PaymentStatus.PENDING && !lateSuccess) {
			return IpnResponse.ALREADY_CONFIRMED;
		}

		Result result = this.state.settle(payment, callback.success() ? Outcome.SUCCEEDED : Outcome.FAILED,
				callback.txnNo(), callback.responseCode());
		return (result == Result.APPLIED) ? IpnResponse.CONFIRMED : IpnResponse.ALREADY_CONFIRMED;
	}

}
