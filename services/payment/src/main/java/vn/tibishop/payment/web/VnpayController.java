package vn.tibishop.payment.web;

import java.net.URI;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.UriComponentsBuilder;

import vn.tibishop.payment.config.PaymentProperties;
import vn.tibishop.payment.ipn.IpnResponse;
import vn.tibishop.payment.ipn.IpnService;
import vn.tibishop.payment.provider.InvalidSignatureException;
import vn.tibishop.payment.provider.PaymentProvider;
import vn.tibishop.payment.provider.ProviderCallback;

@RestController
@RequestMapping("/payments/vnpay")
class VnpayController {

	private final IpnService ipn;

	private final PaymentProvider provider;

	private final PaymentProperties props;

	VnpayController(IpnService ipn, PaymentProvider provider, PaymentProperties props) {
		this.ipn = ipn;
		this.provider = provider;
		this.props = props;
	}

	/** Server-to-server notification from VNPay: the only input that settles a payment. */
	@GetMapping("/ipn")
	IpnResponse ipn(@RequestParam Map<String, String> params) {
		return this.ipn.handle(params);
	}

	/**
	 * Where VNPay sends the buyer's browser. It only shows the result: the
	 * browser can be faked or closed, so the order status comes from the IPN.
	 */
	@GetMapping("/return")
	ResponseEntity<Void> returnPage(@RequestParam Map<String, String> params) {
		UriComponentsBuilder target = UriComponentsBuilder.fromUriString(this.props.frontendResultUrl());
		try {
			ProviderCallback callback = this.provider.verifyCallback(params);
			target.queryParam("orderId", callback.txnRef())
				.queryParam("result", callback.success() ? "success" : "failed");
		}
		catch (InvalidSignatureException | IllegalArgumentException ex) {
			target.queryParam("result", "invalid");
		}
		URI location = target.encode().build().toUri();
		return ResponseEntity.status(HttpStatus.FOUND).location(location).build();
	}

}
