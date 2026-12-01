package vn.tibishop.payment.grpc;

import java.util.function.Supplier;

import io.grpc.Status;
import io.grpc.stub.StreamObserver;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.stereotype.Service;

import vn.tibishop.payment.domain.PaymentException;
import vn.tibishop.payment.domain.PaymentService;

@Service
public class PaymentGrpcService extends PaymentServiceGrpc.PaymentServiceImplBase {

	private static final Logger log = LoggerFactory.getLogger(PaymentGrpcService.class);

	private final PaymentService payments;

	public PaymentGrpcService(PaymentService payments) {
		this.payments = payments;
	}

	@Override
	public void createPayment(CreatePaymentRequest request, StreamObserver<Payment> response) {
		respond(response, () -> toProto(
				this.payments.create(request.getOrderId(), request.getAmount(), request.getClientIp())));
	}

	@Override
	public void getPayment(GetPaymentRequest request, StreamObserver<Payment> response) {
		respond(response, () -> toProto(this.payments.get(request.getOrderId())));
	}

	private static void respond(StreamObserver<Payment> response, Supplier<Payment> call) {
		Payment payment;
		try {
			payment = call.get();
		}
		catch (PaymentException ex) {
			Status status = switch (ex.reason()) {
				case INVALID_ARGUMENT -> Status.INVALID_ARGUMENT;
				case NOT_FOUND -> Status.NOT_FOUND;
				case CONFLICT -> Status.FAILED_PRECONDITION;
			};
			response.onError(status.withDescription(ex.getMessage()).asRuntimeException());
			return;
		}
		catch (RuntimeException ex) {
			log.error("Payment RPC failed", ex);
			response.onError(Status.INTERNAL.withDescription("Payment service error").asRuntimeException());
			return;
		}
		response.onNext(payment);
		response.onCompleted();
	}

	static Payment toProto(vn.tibishop.payment.domain.Payment p) {
		Payment.Builder builder = Payment.newBuilder()
			.setOrderId(p.orderId())
			.setAmount(p.amount())
			.setStatus(p.status().name())
			.setPaymentUrl(p.paymentUrl())
			.setExpiresAt(p.expiresAt().toEpochMilli());
		if (p.providerTxnNo() != null) {
			builder.setProviderTxnNo(p.providerTxnNo());
		}
		return builder.build();
	}

}
