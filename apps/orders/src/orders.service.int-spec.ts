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

class FakeProducts {
  decreaseCalls: { productId: string; quantity: number }[] = [];
  increaseCalls: { productId: string; quantity: number }[] = [];
  failDecreaseFor = new Set<string>();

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

  DecreaseProductStock = (req: { productId: string; quantity: number }) => {
    if (this.failDecreaseFor.has(req.productId)) {
      return throwError(() => new Error('Insufficient stock'));
    }
    this.decreaseCalls.push(req);
    return slow({});
  };

  IncreaseProductStock = (req: { productId: string; quantity: number }) => {
    this.increaseCalls.push(req);
    return slow({});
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
    products.decreaseCalls = [];
    products.increaseCalls = [];
    products.failDecreaseFor.clear();
  });

  describe('idempotency', () => {
    it('two concurrent requests with the same key create one order', async () => {
      const [first, second] = await Promise.all([
        service.createOrder(request()),
        service.createOrder(request()),
      ]);

      expect(second.id).toBe(first.id);
      expect(await orderModel.countDocuments()).toBe(1);
      // Stock is decreased by the winner only.
      expect(products.decreaseCalls).toEqual([
        { productId: PRODUCT_A, quantity: 2 },
      ]);
    });

    it('20 concurrent retries still create exactly one order', async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, () => service.createOrder(request())),
      );

      expect(new Set(results.map((o) => o.id)).size).toBe(1);
      expect(await orderModel.countDocuments()).toBe(1);
      expect(products.decreaseCalls).toHaveLength(1);
    });

    it('a later retry returns the stored order without touching stock', async () => {
      const first = await service.createOrder(request());
      const retry = await service.createOrder(request());

      expect(retry).toEqual(first);
      expect(products.decreaseCalls).toHaveLength(1);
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

    it('cancels the order and restores stock when a decrease fails', async () => {
      products.failDecreaseFor.add(PRODUCT_B);
      const items = [
        { productId: PRODUCT_A, quantity: 2 },
        { productId: PRODUCT_B, quantity: 1 },
      ];

      const failed = service.createOrder(request({ items }));
      expect(grpcCode(await failed.catch((e: unknown) => e))).toBe(
        GrpcStatus.ABORTED,
      );

      expect(products.increaseCalls).toEqual([
        { productId: PRODUCT_A, quantity: 2 },
      ]);
      const stored = await orderModel.findOne().lean();
      expect(stored?.status).toBe(OrderStatus.CANCELLED);

      // Retrying the same key returns the cancelled order, not a new one.
      products.failDecreaseFor.clear();
      const retry = await service.createOrder(request({ items }));
      expect(retry.status).toBe(OrderStatus.CANCELLED);
      expect(await orderModel.countDocuments()).toBe(1);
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
