/**
 * Integration tests for OrdersService against a real MongoDB replica set
 * (Testcontainers). Users and Products gRPC clients are faked in-process.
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
import { Observable, throwError, timer, map } from 'rxjs';

import {
  OrderStatus,
  PaymentMethod,
  type CreateOrderRequest,
  type Order as OrderMessage,
} from '@app/common/types/order.pb';
import { AddressType } from '@app/common/types/user.pb';
import { OrdersService } from './orders.service';
import { Order, OrderSchema, type OrderDocument } from './schemas/order.schema';

jest.setTimeout(120_000);

const USER_ID = new Types.ObjectId().toString();
const OTHER_USER_ID = new Types.ObjectId().toString();
const SHOP_OWNER_ID = new Types.ObjectId().toString();
const ADDRESS_ID = new Types.ObjectId().toString();
const PRODUCT_A = new Types.ObjectId().toString();
const PRODUCT_B = new Types.ObjectId().toString();

/** Adds latency so concurrent requests overlap inside createOrder. */
const slow = <T>(value: T, ms = 25): Observable<T> =>
  timer(ms).pipe(map(() => value));

type ReserveRequest = {
  orderId: string;
  items: { productId: string; quantity: number }[];
};

class FakeProducts {
  reserveCalls: ReserveRequest[] = [];
  releaseCalls: string[] = [];
  /** How the next ReserveStock calls fail, if at all. */
  reserveFailure: 'out_of_stock' | 'timeout' | null = null;

  readonly products: Record<string, { price: number; discount: number }> = {
    [PRODUCT_A]: { price: 150_000, discount: 15 },
    [PRODUCT_B]: { price: 99_995, discount: 10 },
  };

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
      return throwError(() => ({
        code: GrpcStatus.FAILED_PRECONDITION,
        details: 'Insufficient stock for product x',
      }));
    }
    if (this.reserveFailure === 'timeout') {
      return throwError(() => ({
        code: GrpcStatus.DEADLINE_EXCEEDED,
        details: 'Deadline exceeded',
      }));
    }
    this.reserveCalls.push(req);
    return slow({ orderId: req.orderId, status: 'RESERVED', items: req.items });
  };

  ReleaseStock = ({ orderId }: { orderId: string }) => {
    this.releaseCalls.push(orderId);
    return slow({ orderId, status: 'RELEASED', items: [] });
  };
}

const fakeUsers = {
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

  const request = (
    overrides: Partial<CreateOrderRequest> = {},
  ): CreateOrderRequest => ({
    userId: USER_ID,
    items: [{ productId: PRODUCT_A, quantity: 2 }],
    paymentMethod: PaymentMethod.VNPAY,
    idempotencyKey: 'key-1',
    ...overrides,
  });

  beforeAll(async () => {
    mongo = await new MongoDBContainer('mongo:7.0').start();
    products = new FakeProducts();

    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(
          `${mongo.getConnectionString()}/orders_test?directConnection=true`,
        ),
        MongooseModule.forFeature([{ name: Order.name, schema: OrderSchema }]),
      ],
      providers: [
        OrdersService,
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
    products.reserveCalls = [];
    products.releaseCalls = [];
    products.reserveFailure = null;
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
    it('stores integer VND amounts and ends in STOCK_RESERVED', async () => {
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
      expect(order.status).toBe(OrderStatus.STOCK_RESERVED);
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
