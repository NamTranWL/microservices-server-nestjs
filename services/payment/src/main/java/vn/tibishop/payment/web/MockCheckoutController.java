package vn.tibishop.payment.web;

import java.net.URI;
import java.time.Clock;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ThreadLocalRandom;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

import vn.tibishop.payment.domain.Payment;
import vn.tibishop.payment.domain.PaymentException;
import vn.tibishop.payment.domain.PaymentService;
import vn.tibishop.payment.ipn.IpnService;
import vn.tibishop.payment.provider.InvalidSignatureException;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.mock.MockProvider;
import vn.tibishop.payment.provider.vnpay.VnpaySigner;

/**
 * Local checkout page for {@code PAYMENT_PROVIDER=mock}. Paying here does what
 * VNPay does: send a signed IPN to this service, then redirect the browser to
 * the return URL. Not loaded with the real VNPay provider.
 */
@RestController
@RequestMapping("/payments/mock/checkout")
@ConditionalOnProperty(name = "payment.provider", havingValue = "mock")
class MockCheckoutController {

	private final PaymentProvider provider;

	private final PaymentService payments;

	private final IpnService ipn;

	private final Clock clock;

	MockCheckoutController(PaymentProvider provider, PaymentService payments, IpnService ipn, Clock clock) {
		this.provider = provider;
		this.payments = payments;
		this.ipn = ipn;
		this.clock = clock;
	}

	@GetMapping(produces = MediaType.TEXT_HTML_VALUE)
	ResponseEntity<String> page(@RequestParam Map<String, String> params) {
		try {
			this.provider.verifyCallback(params);
		}
		catch (InvalidSignatureException | IllegalArgumentException ex) {
			return ResponseEntity.badRequest().body("Invalid payment link");
		}
		Payment payment = this.payments.get(params.get("vnp_TxnRef"));
		String orderId = HtmlUtils.htmlEscape(payment.orderId());
		String html = """
				<!doctype html>
				<html lang="vi"><head><meta charset="utf-8"><title>Mock checkout</title></head>
				<body style="font-family:sans-serif;max-width:28rem;margin:4rem auto">
				  <h1>Mock checkout</h1>
				  <p>Order <code>%s</code></p>
				  <p>Amount <strong>%,d VND</strong> &middot; status %s</p>
				  <form method="post"><input type="hidden" name="orderId" value="%s">
				    <button name="outcome" value="pay">Pay</button>
				    <button name="outcome" value="cancel">Cancel</button>
				  </form>
				</body></html>""".formatted(orderId, payment.amount(), payment.status(), orderId);
		return ResponseEntity.ok(html);
	}

	@PostMapping
	ResponseEntity<Void> complete(@RequestParam String orderId, @RequestParam String outcome) {
		Payment payment = this.payments.get(orderId);
		boolean paid = "pay".equals(outcome);

		Map<String, String> params = new TreeMap<>();
		params.put("vnp_TmnCode", ((MockProvider) this.provider).gateway().tmnCode());
		params.put("vnp_Amount", Long.toString(payment.amount() * 100));
		params.put("vnp_TxnRef", payment.providerTxnRef());
		params.put("vnp_OrderInfo", "Thanh toan don hang " + payment.orderId());
		params.put("vnp_ResponseCode", paid ? "00" : "24");
		params.put("vnp_TransactionStatus", paid ? "00" : "02");
		params.put("vnp_TransactionNo", Long.toString(ThreadLocalRandom.current().nextLong(10_000_000L, 99_999_999L)));
		params.put("vnp_BankCode", "MOCK");
		params.put("vnp_PayDate", VnpaySigner.DATE.format(this.clock.instant()));
		params.put(VnpaySigner.SECURE_HASH,
				VnpaySigner.sign(((MockProvider) this.provider).gateway().hashSecret(), params));

		this.ipn.handle(params); // what VNPay's server would call

		String returnUrl = ((MockProvider) this.provider).gateway().returnUrl() + "?"
				+ VnpaySigner.canonicalQuery(params) + "&" + VnpaySigner.SECURE_HASH + "="
				+ params.get(VnpaySigner.SECURE_HASH);
		return ResponseEntity.status(HttpStatus.SEE_OTHER).location(URI.create(returnUrl)).build();
	}

	@ExceptionHandler(PaymentException.class)
	ResponseEntity<String> unknownPayment(PaymentException ex) {
		return ResponseEntity.status(HttpStatus.NOT_FOUND).contentType(MediaType.TEXT_PLAIN).body(ex.getMessage());
	}

}
