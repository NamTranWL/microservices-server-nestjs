package vn.tibishop.payment;

import org.springframework.boot.SpringApplication;

/** Runs the service locally against throwaway Postgres and Kafka containers. */
public class TestPaymentApplication {

	public static void main(String[] args) {
		SpringApplication.from(PaymentApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
