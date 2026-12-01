package vn.tibishop.payment.config;

import java.time.Duration;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties("payment")
public record PaymentProperties(
		@NotBlank String provider,
		@NotBlank String publicBaseUrl,
		@NotBlank String frontendResultUrl,
		@NotBlank String eventsTopic,
		@NotNull Duration ttl,
		@Valid @NotNull Jobs jobs,
		@Valid @NotNull Gateway vnpay,
		@Valid @NotNull Gateway mock) {

	public record Jobs(
			boolean enabled,
			@NotNull Duration reconcileInterval,
			@NotNull Duration reconcileAfter,
			@NotNull Duration expiryGrace,
			@NotNull Duration relayInterval) {
	}

	/** Merchant settings of a VNPay-compatible gateway. */
	public record Gateway(String tmnCode, String hashSecret, String payUrl, String apiUrl, String returnUrl) {
	}

}
