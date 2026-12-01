package vn.tibishop.payment.provider;

public class InvalidSignatureException extends RuntimeException {

	private static final long serialVersionUID = 1L;

	public InvalidSignatureException(String message) {
		super(message);
	}

}
