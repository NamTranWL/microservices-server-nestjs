/**
 * Integration tests for OrdersService against a real MongoDB replica set
 * (Testcontainers). Users, Products and Payment gRPC clients are faked
 * in-process.
 *
 * Requires Docker.
 */
import { Test } from '@nestjs/testing';
import type { INestApplicationContext } from '@nestjs/common';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import {
  MongoDBContainer,
  type StartedMongoDBContainer,
} from '@testcontainers/mongodb';
import { Types, type Model } from 'mongoose';

import {
  OrderStatus,
  PaymentMethod,
  type CreateOrderRequest,
  type Order as OrderMessage,
} from '@app/common/types/order.pb';
import { OrdersService } from './orders.service';
import { Order, OrderSchema, type OrderDocument } from './schemas/order.schema';
import {
  ProcessedEvent,
  ProcessedEventSchema,
} from './schemas/processed-event.schema';
import { OrderSagaService } from './saga/order-saga.service';
import {
  FakePayments,
  FakeProducts,
  PRODUCT_A,
  PRODUCT_B,
  SHOP_OWNER_ID,
  fakeUsers,
} from '../test/fakes';

jest.setTimeout(120_000);

const USER_ID = new Types.ObjectId().toString();
const OTHER_USER_ID = new Types.ObjectId().toString();

function grpcCode(error: unknown): number | undefined {
  if (error instanceof RpcException) {
    return (error.getError() as { code?: number }).code;
  }
  return undefined;
}

describe('OrdersService (MongoDB integration)', () => {
  let mongo: StartedMongoDBContainer;
  let app: INestApplicationContext;
  let service: OrdersService;
  let orderModel: Model<OrderDocument>;
  let products: FakeProducts;
  let payments: FakePayments;

  const request = (
    overrides: Partial<CreateOrderRequest> = {},
  ): CreateOrderRequest => ({
    userId: USER_ID,
    items: [{ productId: PRODUCT_A, quantity: 2 }],
    paymentMethod: PaymentMethod.VNPAY,
    idempotencyKey: 'key-1',
    clientIp: '203.0.113.9',
    ...overrides,
  });

  beforeAll(async () => {
    mongo = await new MongoDBContainer('mongo:7.0').start();
    products = new FakeProducts();
    payments = new FakePayments();

    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(
          `${mongo.getConnectionString()}/orders_test?directConnection=true`,
        ),
        MongooseModule.forFeature([
          { name: Order.name, schema: OrderSchema },
          { name: ProcessedEvent.name, schema: ProcessedEventSchema },
        ]),
      ],
      providers: [
        OrdersService,
        OrderSagaService,
        {
          provide: 'PAYMENTS_PACKAGE',
          useValue: { getService: () => payments },
        },
        {
          provide: 'PRODUCTS_PACKAGE',
          useValue: { getService: () => products },
        },
        { provide: 'USERS_PACKAGE', useValue: { getService: () => fakeUsers } },
      ],
    }).compile();

    app = await moduleRef.init();
    service = app.get(OrdersService);
    orderModel = app.get<Model<OrderDocument>>(getModelToken(Order.name));
    // Indexes are built in the background; the race tests need them now.
    await orderModel.syncIndexes();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  beforeEach(async () => {
    await orderModel.deleteMany({});
    products.reset();
    payments.reset();
  });

  describe('idempotency', () => {
    it('two concurrent requests with the same key create one order', async () => {
      const [first, second] = await Promise.all([
        service.createOrder(request()),
        service.createOrder(request()),
      ]);

      expect(second.id).toBe(first.id);
      expect(await orderModel.countDocuments()).toBe(1);
      // Stock is reserved by the winner only, for its own order id.
      expect(products.reserveCalls).toEqual([
        { orderId: first.id, items: [{ productId: PRODUCT_A, quantity: 2 }] },
      ]);
    });

    it('20 concurrent retries still create exactly one order', async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, () => service.createOrder(request())),
      );

      expect(new Set(results.map((o) => o.id)).size).toBe(1);
      expect(await orderModel.countDocuments()).toBe(1);
      expect(products.reserveCalls).toHaveLength(1);
    });

    it('a later retry returns the stored order without touching stock', async () => {
      const first = await service.createOrder(request());
      const retry = await service.createOrder(request());

      expect(retry).toEqual(first);
      expect(products.reserveCalls).toHaveLength(1);
    });

    it('item order does not matter for the same key', async () => {
      const items = [
        { productId: PRODUCT_A, quantity: 1 },
        { productId: PRODUCT_B, quantity: 3 },
      ];
      const first = await service.createOrder(request({ items }));
      const reordered = await service.createOrder(
        request({ items: [...items].reverse() }),
      );

      expect(reordered.id).toBe(first.id);
    });

    it('rejects the same key reused with a different body', async () => {
      await service.createOrder(request());

      const reuse = service.createOrder(
        request({ items: [{ productId: PRODUCT_A, quantity: 5 }] }),
      );

      await expect(reuse).rejects.toBeInstanceOf(RpcException);
      expect(grpcCode(await reuse.catch((e: unknown) => e))).toBe(
        GrpcStatus.INVALID_ARGUMENT,
      );
      expect(await orderModel.countDocuments()).toBe(1);
    });

    it('scopes keys per user and per key', async () => {
      await service.createOrder(request());
      await service.createOrder(request({ idempotencyKey: 'key-2' }));
      await service.createOrder(request({ userId: OTHER_USER_ID }));

      expect(await orderModel.countDocuments()).toBe(3);
    });

    it('requires a key', async () => {
      const missing = service.createOrder(request({ idempotencyKey: '  ' }));

      expect(grpcCode(await missing.catch((e: unknown) => e))).toBe(
        GrpcStatus.INVALID_ARGUMENT,
      );
      expect(await orderModel.countDocuments()).toBe(0);
    });
  });

  describe('money and status', () => {
    it('stores integer VND amounts and ends awaiting payment', async () => {
      const order: OrderMessage = await service.createOrder(
        request({
          items: [
            { productId: PRODUCT_A, quantity: 2 }, // 150_000 -15% = 127_500
            { productId: PRODUCT_B, quantity: 1 }, // 99_995 -10% = 89_995.5 → 89_996
          ],
        }),
      );

      expect(order.items.map((i) => i.price)).toEqual([127_500, 89_996]);
      expect(order.totalAmount).toBe(2 * 127_500 + 89_996);
      expect(order.status).toBe(OrderStatus.AWAITING_PAYMENT);
      expect(order.paymentUrl).toBe(
        `https://pay.example.test/checkout?ref=${order.id}`,
      );
      expect(order.paymentExpiresAt).toBeGreaterThan(Date.now());
      expect(payments.createCalls).toEqual([
        {
          orderId: order.id,
          amount: order.totalAmount,
          clientIp: '203.0.113.9',
        },
      ]);
    });

    it('cancels and releases when stock is insufficient', async () => {
      products.reserveFailure = 'out_of_stock';

      const failed = service.createOrder(request());
      expect(grpcCode(await failed.catch((e: unknown) => e))).toBe(
        GrpcStatus.FAILED_PRECONDITION,
      );

      const stored = await orderModel.findOne().lean();
      expect(stored?.status).toBe(OrderStatus.CANCELLED);
      expect(products.releaseCalls).toEqual([String(stored?._id)]);
      expect(stored?.stockSettledAt).toBeInstanceOf(Date);

      // Retrying the same key returns the cancelled order, not a new one.
      products.reserveFailure = null;
      const retry = await service.createOrder(request());
      expect(retry.status).toBe(OrderStatus.CANCELLED);
      expect(await orderModel.countDocuments()).toBe(1);
      expect(products.reserveCalls).toHaveLength(0);
    });

    it('releases on a timeout because the reservation outcome is unknown', async () => {
      products.reserveFailure = 'timeout';

      const failed = service.createOrder(request());
      expect(grpcCode(await failed.catch((e: unknown) => e))).toBe(
        GrpcStatus.ABORTED,
      );

      const stored = await orderModel.findOne().lean();
      expect(stored?.status).toBe(OrderStatus.CANCELLED);
      expect(products.releaseCalls).toEqual([String(stored?._id)]);
    });
  });

  describe('payment step', () => {
    it('cancels and releases the stock when the payment is refused', async () => {
      payments.createFailure = 'refused';

      const failed = service.createOrder(request());
      expect(grpcCode(await failed.catch((e: unknown) => e))).toBe(
        GrpcStatus.FAILED_PRECONDITION,
      );

      const stored = await orderModel.findOne().lean();
      expect(stored?.status).toBe(OrderStatus.CANCELLED);
      expect(products.releaseCalls).toEqual([String(stored?._id)]);
    });

    it('keeps the stock when the payment service is down, and a retry finishes the order', async () => {
      payments.createFailure = 'unavailable';

      const failed = service.createOrder(request());
      expect(grpcCode(await failed.catch((e: unknown) => e))).toBe(
        GrpcStatus.UNAVAILABLE,
      );
      expect((await orderModel.findOne().lean())?.status).toBe(
        OrderStatus.STOCK_RESERVED,
      );
      expect(products.releaseCalls).toEqual([]);

      payments.createFailure = null;
      const retry = await service.createOrder(request());

      expect(retry.status).toBe(OrderStatus.AWAITING_PAYMENT);
      expect(retry.paymentUrl).not.toBe('');
      expect(products.reserveCalls).toHaveLength(1);
      expect(await orderModel.countDocuments()).toBe(1);
    });

    it('a replayed order awaiting payment returns the same payment link', async () => {
      const first = await service.createOrder(request());
      const again = await service.createOrder(request());

      expect(again.paymentUrl).toBe(first.paymentUrl);
      expect(payments.createCalls).toHaveLength(1);
    });
  });

  describe('updateOrderStatus', () => {
    async function paidOrder(): Promise<string> {
      const order = await service.createOrder(request());
      await orderModel.updateOne(
        { _id: order.id },
        { $set: { status: OrderStatus.PAID } },
      );
      return order.id;
    }

    it('lets the shop owner confirm a paid order', async () => {
      const id = await paidOrder();

      const updated = await service.updateOrderStatus(
        id,
        OrderStatus.CONFIRMED,
        SHOP_OWNER_ID,
      );

      expect(updated.status).toBe(OrderStatus.CONFIRMED);
    });

    it('rejects skipping steps and unpaid orders', async () => {
      const id = await paidOrder();
      const skip = service.updateOrderStatus(
        id,
        OrderStatus.SHIPPED,
        SHOP_OWNER_ID,
      );
      expect(grpcCode(await skip.catch((e: unknown) => e))).toBe(
        GrpcStatus.FAILED_PRECONDITION,
      );

      const unpaid = await service.createOrder(
        request({ idempotencyKey: 'unpaid' }),
      );
      const confirmUnpaid = service.updateOrderStatus(
        unpaid.id,
        OrderStatus.CONFIRMED,
        SHOP_OWNER_ID,
      );
      expect(grpcCode(await confirmUnpaid.catch((e: unknown) => e))).toBe(
        GrpcStatus.FAILED_PRECONDITION,
      );
    });

    it('rejects other users and unknown statuses', async () => {
      const id = await paidOrder();

      const stranger = service.updateOrderStatus(
        id,
        OrderStatus.CONFIRMED,
        OTHER_USER_ID,
      );
      expect(grpcCode(await stranger.catch((e: unknown) => e))).toBe(
        GrpcStatus.PERMISSION_DENIED,
      );

      const legacy = service.updateOrderStatus(id, 'NOT_PAID', SHOP_OWNER_ID);
      expect(grpcCode(await legacy.catch((e: unknown) => e))).toBe(
        GrpcStatus.INVALID_ARGUMENT,
      );
    });

    it('applies exactly one of two concurrent identical updates', async () => {
      const id = await paidOrder();

      const results = await Promise.allSettled([
        service.updateOrderStatus(id, OrderStatus.CONFIRMED, SHOP_OWNER_ID),
        service.updateOrderStatus(id, OrderStatus.CONFIRMED, SHOP_OWNER_ID),
      ]);

      const ok = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );
      expect(ok).toHaveLength(1);
      expect(failed).toHaveLength(1);
      // The loser either saw the new status or lost the compare-and-set.
      expect([GrpcStatus.ABORTED, GrpcStatus.FAILED_PRECONDITION]).toContain(
        grpcCode(failed[0].reason),
      );
      expect((await orderModel.findById(id).lean())?.status).toBe(
        OrderStatus.CONFIRMED,
      );
    });
  });
});
