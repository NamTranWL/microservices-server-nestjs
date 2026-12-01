import { Observable } from 'rxjs';

export const PAYMENT_SERVICE_NAME = 'PaymentService';
export const PAYMENTS_PACKAGE = 'payments';

export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
  /** The gateway reported success after the payment had expired or failed. */
  NEEDS_REFUND = 'NEEDS_REFUND',
}

export interface CreatePaymentRequest {
  orderId: string;
  /** VND */
  amount: number;
  clientIp: string;
}

export interface GetPaymentRequest {
  orderId: string;
}

export interface Payment {
  orderId: string;
  /** VND */
  amount: number;
  status: PaymentStatus;
  paymentUrl: string;
  /** Epoch milliseconds */
  expiresAt: number;
  providerTxnNo: string;
}

export interface PaymentServiceClient {
  /** Idempotent per orderId; a different amount is FAILED_PRECONDITION. */
  CreatePayment(data: CreatePaymentRequest): Observable<Payment>;
  GetPayment(data: GetPaymentRequest): Observable<Payment>;
}
