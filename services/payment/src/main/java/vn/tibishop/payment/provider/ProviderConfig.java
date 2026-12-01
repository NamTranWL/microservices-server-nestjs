package vn.tibishop.payment.provider;

import java.time.Clock;
import java.time.Duration;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import vn.tibishop.payment.config.PaymentProperties;
import vn.tibishop.payment.config.PaymentProperties.Gateway;
import vn.tibishop.payment.provider.mock.MockProvider;
import vn.tibishop.payment.provider.vnpay.VnpayProvider;

@Configuration(proxyBeanMethods = false)
class ProviderConfig {

	@Bean
	PaymentProvider paymentProvider(PaymentProperties props, Clock clock) {
		return switch (props.provider()) {
			case "vnpay" -> {
				Gateway vnpay = props.vnpay();
				if (!StringUtils.hasText(vnpay.tmnCode()) || !StringUtils.hasText(vnpay.hashSecret())) {
					throw new IllegalStateException(
							"VNPAY_TMN_CODE and VNPAY_HASH_SECRET must be set when PAYMENT_PROVIDER=vnpay");
				}
				SimpleClientHttpRequestFactory http = new SimpleClientHttpRequestFactory();
				http.setConnectTimeout(Duration.ofSeconds(5));
				http.setReadTimeout(Duration.ofSeconds(15));
				yield new VnpayProvider(vnpay, clock, RestClient.builder().requestFactory(http).build());
			}
			case "mock" -> {
				String base = props.publicBaseUrl();
				yield new MockProvider(new Gateway(props.mock().tmnCode(), props.mock().hashSecret(),
						base + "/payments/mock/checkout", null, base + "/payments/vnpay/return"), clock);
			}
			default -> throw new IllegalStateException("Unknown PAYMENT_PROVIDER: " + props.provider());
		};
	}

}
