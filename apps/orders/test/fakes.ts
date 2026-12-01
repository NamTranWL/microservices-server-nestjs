/**
 * In-process fakes of the users, products and payment gRPC clients, shared by
 * the orders integration tests.
 */
import { status as GrpcStatus } from '@grpc/grpc-js';
import { Types } from 'mongoose';
import { Observable, map, throwError, timer } from 'rxjs';

import {
  PaymentStatus,
  type CreatePaymentRequest,
  type Payment,
} from '@app/common/types/payment.pb';
import { AddressType } from '@app/common/types/user.pb';

export const SHOP_OWNER_ID = new Types.ObjectId().toString();
export const ADDRESS_ID = new Types.ObjectId().toString();
export const PRODUCT_A = new Types.ObjectId().toString();
export const PRODUCT_B = new Types.ObjectId().toString();

/** Adds latency so concurrent requests overlap. */
export const slow = <T>(value: T, ms = 25): Observable<T> =>
  timer(ms).pipe(map(() => value));

const grpcError = (code: GrpcStatus, details: string) =>
  throwError(() => ({ code, details }));

type ReserveRequest = {
  orderId: string;
  items: { productId: string; quantity: number }[];
};

export class FakeProducts {
  reserveCalls: ReserveRequest[] = [];
  releaseCalls: string[] = [];
  commitCalls: string[] = [];
  /** How the next ReserveStock calls fail, if at all. */
  reserveFailure: 'out_of_stock' | 'timeout' | null = null;
  /** Make CommitStock/ReleaseStock fail (products down). */
  settleUnavailable = false;

  readonly products: Record<string, { price: number; discount: number }> = {
    [PRODUCT_A]: { price: 150_000, discount: 15 },
    [PRODUCT_B]: { price: 99_995, discount: 10 },
  };

  reset() {
    this.reserveCalls = [];
    this.releaseCalls = [];
    this.commitCalls = [];
    this.reserveFailure = null;
    this.settleUnavailable = false;
  }

  GetProduct = ({ id }: { id: string }) =>
    slow({
      id,
      name: `Product ${id.slice(-4)}`,
      price: this.products[id].price,
      discount: this.products[id].discount,
      stock: 1_000,
      shopOwnerId: SHOP_OWNER_ID,
    });

  ReserveStock = (req: ReserveRequest) => {
    if (this.reserveFailure === 'out_of_stock') {
      return grpcError(
        GrpcStatus.FAILED_PRECONDITION,
        'Insufficient stock for product x',
      );
    }
    if (this.reserveFailure === 'timeout') {
      return grpcError(GrpcStatus.DEADLINE_EXCEEDED, 'Deadline exceeded');
    }
    this.reserveCalls.push(req);
    return slow({ orderId: req.orderId, status: 'RESERVED', items: req.items });
  };

  ReleaseStock = ({ orderId }: { orderId: string }) => {
    if (this.settleUnavailable) {
      return grpcError(GrpcStatus.UNAVAILABLE, 'products is down');
    }
    this.releaseCalls.push(orderId);
    return slow({ orderId, status: 'RELEASED', items: [] });
  };

  CommitStock = ({ orderId }: { orderId: string }) => {
    if (this.settleUnavailable) {
      return grpcError(GrpcStatus.UNAVAILABLE, 'products is down');
    }
    this.commitCalls.push(orderId);
    return slow({ orderId, status: 'COMMITTED', items: [] });
  };
}

export class FakePayments {
  createCalls: CreatePaymentRequest[] = [];
  createFailure: 'refused' | 'unavailable' | null = null;
  readonly payments = new Map<string, Payment>();

  reset() {
    this.createCalls = [];
    this.createFailure = null;
    this.payments.clear();
  }

  /** Sets the stored payment's status, as the payment service would. */
  setStatus(orderId: string, status: PaymentStatus) {
    const payment = this.payments.get(orderId);
    if (!payment) throw new Error(`No fake payment for ${orderId}`);
    this.payments.set(orderId, { ...payment, status });
  }

  CreatePayment = (req: CreatePaymentRequest) => {
    if (this.createFailure === 'refused') {
      return grpcError(GrpcStatus.FAILED_PRECONDITION, 'amount mismatch');
    }
    if (this.createFailure === 'unavailable') {
      return grpcError(GrpcStatus.UNAVAILABLE, 'payment service is down');
    }
    this.createCalls.push(req);
    const payment = this.payments.get(req.orderId) ?? {
      orderId: req.orderId,
      amount: req.amount,
      status: PaymentStatus.PENDING,
      paymentUrl: `https://pay.example.test/checkout?ref=${req.orderId}`,
      expiresAt: Date.now() + 15 * 60_000,
      providerTxnNo: '',
    };
    this.payments.set(req.orderId, payment);
    return slow(payment);
  };

  GetPayment = ({ orderId }: { orderId: string }) => {
    const payment = this.payments.get(orderId);
    return payment
      ? slow(payment)
      : grpcError(GrpcStatus.NOT_FOUND, `No payment for order ${orderId}`);
  };
}

export const fakeUsers = {
  GetProfile: ({ id }: { id: string }) =>
    slow({ id, defaultAddressId: ADDRESS_ID }),
  GetAddressById: () =>
    slow({
      id: ADDRESS_ID,
      name: 'Nguyen Van A',
      phone: '0900000000',
      city: 'Ha Noi',
      district: 'Hai Ba Trung',
      ward: 'Bach Khoa',
      street: '1 Dai Co Viet',
      type: AddressType.HOME,
    }),
};
