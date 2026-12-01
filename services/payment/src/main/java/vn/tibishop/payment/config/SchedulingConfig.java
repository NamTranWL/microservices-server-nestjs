package vn.tibishop.payment.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Background jobs (reconciliation, outbox relay); tests turn them off and run them by hand. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnBooleanProperty(name = "payment.jobs.enabled", matchIfMissing = true)
class SchedulingConfig {

}
