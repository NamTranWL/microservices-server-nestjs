/**
 * Integration tests for stock reservations against a real MongoDB
 * (Testcontainers), so concurrent conditional updates race for real.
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

import { StockReservationStatus } from '@app/common/types/product.pb';
import {
  Product,
  ProductSchema,
  type ProductDocument,
} from '../product.schema';
import {
  StockReservation,
  StockReservationSchema,
  type StockReservationDocument,
} from './stock-reservation.schema';
import { StockReservationService } from './stock-reservation.service';

jest.setTimeout(300_000);

const SHOP_OWNER_ID = new Types.ObjectId().toString();

function grpcCode(error: unknown): number | undefined {
  return error instanceof RpcException
    ? (error.getError() as { code?: number }).code
    : undefined;
}

async function codeOf(promise: Promise<unknown>): Promise<number | undefined> {
  return grpcCode(
    await promise.then(
      () => undefined,
      (e: unknown) => e,
    ),
  );
}

describe('StockReservationService (MongoDB integration)', () => {
  let mongo: StartedMongoDBContainer;
  let app: INestApplicationContext;
  let service: StockReservationService;
  let products: Model<ProductDocument>;
  let reservations: Model<StockReservationDocument>;

  async function createProduct(stock: number): Promise<string> {
    const product = await products.create({
      name: `Product ${stock}`,
      description: 'test',
      price: 100_000,
      category: 'test',
      stock,
      shopOwnerId: SHOP_OWNER_ID,
    });
    return product._id.toString();
  }

  async function stockOf(productId: string): Promise<number | undefined> {
    return (await products.findById(productId).lean())?.stock;
  }

  const newOrderId = () => new Types.ObjectId().toString();

  beforeAll(async () => {
    mongo = await new MongoDBContainer('mongo:7.0').start();
    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(
          `${mongo.getConnectionString()}/products_test?directConnection=true`,
        ),
        MongooseModule.forFeature([
          { name: Product.name, schema: ProductSchema },
          { name: StockReservation.name, schema: StockReservationSchema },
        ]),
      ],
      providers: [StockReservationService],
    }).compile();

    app = await moduleRef.init();
    service = app.get(StockReservationService);
    products = app.get<Model<ProductDocument>>(getModelToken(Product.name));
    reservations = app.get<Model<StockReservationDocument>>(
      getModelToken(StockReservation.name),
    );
    await products.createCollection();
    await reservations.createCollection();
    await reservations.syncIndexes();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  beforeEach(async () => {
    await products.deleteMany({});
    await reservations.deleteMany({});
  });

  describe('concurrency', () => {
    it('1,000 concurrent reservations for 100 units: exactly 100 succeed, stock never negative', async () => {
      const productId = await createProduct(100);

      // Sample the stock while the reservations run.
      let minSeen = Number.POSITIVE_INFINITY;
      let sampling = true;
      const sampler = (async () => {
        while (sampling) {
          const stock = await stockOf(productId);
          if (stock !== undefined) minSeen = Math.min(minSeen, stock);
          await new Promise((r) => setTimeout(r, 2));
        }
      })();

      const results = await Promise.allSettled(
        Array.from({ length: 1_000 }, () =>
          service.reserve({
            orderId: newOrderId(),
            items: [{ productId, quantity: 1 }],
          }),
        ),
      );
      sampling = false;
      await sampler;

      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );
      expect(succeeded).toHaveLength(100);
      expect(rejected).toHaveLength(900);
      // Every failure is a clean "out of stock", never a crash or conflict.
      expect(
        new Set(rejected.map((r) => grpcCode(r.reason as unknown))),
      ).toEqual(new Set([GrpcStatus.FAILED_PRECONDITION]));

      expect(await stockOf(productId)).toBe(0);
      expect(minSeen).toBeGreaterThanOrEqual(0);
      expect(
        await reservations.countDocuments({
          status: StockReservationStatus.RESERVED,
        }),
      ).toBe(100);
    });

    it('concurrent retries of the same order reserve once', async () => {
      const productId = await createProduct(10);
      const orderId = newOrderId();
      const req = { orderId, items: [{ productId, quantity: 3 }] };

      const results = await Promise.all(
        Array.from({ length: 10 }, () => service.reserve(req)),
      );

      expect(
        results.every((r) => r.status === StockReservationStatus.RESERVED),
      ).toBe(true);
      expect(await stockOf(productId)).toBe(7);
      expect(await reservations.countDocuments()).toBe(1);
    });

    it('concurrent releases return the stock exactly once', async () => {
      const productId = await createProduct(10);
      const orderId = newOrderId();
      await service.reserve({ orderId, items: [{ productId, quantity: 4 }] });

      await Promise.all(
        Array.from({ length: 10 }, () => service.release(orderId)),
      );

      expect(await stockOf(productId)).toBe(10);
    });

    it('a release racing an in-flight reserve leaves nothing held', async () => {
      for (let round = 0; round < 20; round++) {
        const ids = await Promise.all(
          Array.from({ length: 5 }, () => createProduct(10)),
        );
        const orderId = newOrderId();

        await Promise.allSettled([
          service.reserve({
            orderId,
            items: ids.map((productId) => ({ productId, quantity: 1 })),
          }),
          service.release(orderId),
        ]);

        for (const id of ids) {
          expect(await stockOf(id)).toBe(10);
        }
        expect((await reservations.findOne({ orderId }).lean())?.status).toBe(
          StockReservationStatus.RELEASED,
        );
      }
    });

    it('a release landing between two item takes wins over the reserve', async () => {
      const first = await createProduct(10);
      const second = await createProduct(10);
      const orderId = newOrderId();

      // Run release right after the reserve takes its first item.
      const updateOne = products.updateOne.bind(products);
      let injected = false;
      const spy = jest.spyOn(products, 'updateOne').mockImplementation(((
        ...args: Parameters<typeof updateOne>
      ) => {
        const query = updateOne(...args);
        if (injected || !JSON.stringify(args[0]).includes('$gte')) {
          return query;
        }
        injected = true;
        return query.then(async (res) => {
          await service.release(orderId);
          return res;
        });
      }) as typeof products.updateOne);

      try {
        expect(
          await codeOf(
            service.reserve({
              orderId,
              items: [
                { productId: first, quantity: 3 },
                { productId: second, quantity: 4 },
              ],
            }),
          ),
        ).toBe(GrpcStatus.FAILED_PRECONDITION);
      } finally {
        spy.mockRestore();
      }

      expect(injected).toBe(true);
      expect(await stockOf(first)).toBe(10);
      expect(await stockOf(second)).toBe(10);
      expect((await reservations.findOne({ orderId }).lean())?.status).toBe(
        StockReservationStatus.RELEASED,
      );
    });

    it('a release racing a commit: exactly one wins and stock stays consistent', async () => {
      const productId = await createProduct(10);
      const orderId = newOrderId();
      await service.reserve({ orderId, items: [{ productId, quantity: 4 }] });

      const [release, commit] = await Promise.allSettled([
        service.release(orderId),
        service.commit(orderId),
      ]);

      const stored = await reservations.findOne({ orderId }).lean();
      if (stored?.status === StockReservationStatus.COMMITTED) {
        expect(commit.status).toBe('fulfilled');
        expect(release.status).toBe('rejected');
        expect(await stockOf(productId)).toBe(6);
      } else {
        expect(stored?.status).toBe(StockReservationStatus.RELEASED);
        expect(release.status).toBe('fulfilled');
        expect(commit.status).toBe('rejected');
        expect(await stockOf(productId)).toBe(10);
      }
    });
  });

  describe('reserve', () => {
    it('is all-or-nothing across items', async () => {
      const plenty = await createProduct(5);
      const scarce = await createProduct(1);

      const code = await codeOf(
        service.reserve({
          orderId: newOrderId(),
          items: [
            { productId: plenty, quantity: 2 },
            { productId: scarce, quantity: 2 },
          ],
        }),
      );

      expect(code).toBe(GrpcStatus.FAILED_PRECONDITION);
      expect(await stockOf(plenty)).toBe(5);
      expect(await stockOf(scarce)).toBe(1);
      expect(await reservations.findOne().lean()).toMatchObject({
        status: StockReservationStatus.RELEASED,
        failureReason: `Insufficient stock for product ${scarce}`,
      });
      expect(
        await products.countDocuments({ pendingReservations: { $ne: [] } }),
      ).toBe(0);
    });

    it('a failed order stays failed when retried, without touching stock', async () => {
      const productId = await createProduct(1);
      const req = {
        orderId: newOrderId(),
        items: [{ productId, quantity: 2 }],
      };
      await codeOf(service.reserve(req));
      await products.updateOne({ _id: productId }, { $set: { stock: 10 } });

      expect(await codeOf(service.reserve(req))).toBe(
        GrpcStatus.FAILED_PRECONDITION,
      );
      expect(await stockOf(productId)).toBe(10);
    });

    it('resumes a reservation that crashed half way, taking each item once', async () => {
      const first = await createProduct(5);
      const second = await createProduct(5);
      const orderId = newOrderId();
      const items = [
        { productId: first, quantity: 2 },
        { productId: second, quantity: 3 },
      ].sort((a, b) => (a.productId < b.productId ? -1 : 1));
      // Simulate a crash after the first item was taken.
      await reservations.create({
        orderId,
        items,
        status: StockReservationStatus.RESERVING,
      });
      await products.updateOne(
        { _id: items[0].productId },
        {
          $inc: { stock: -items[0].quantity },
          $addToSet: { pendingReservations: orderId },
        },
      );

      const result = await service.reserve({ orderId, items });

      expect(result.status).toBe(StockReservationStatus.RESERVED);
      expect(await stockOf(first)).toBe(3);
      expect(await stockOf(second)).toBe(2);
    });

    it('never returns the internal RESERVING status', async () => {
      const productId = await createProduct(5);
      const orderId = newOrderId();
      const req = { orderId, items: [{ productId, quantity: 1 }] };

      const results = await Promise.all(
        Array.from({ length: 20 }, () => service.reserve(req)),
      );

      expect(new Set(results.map((r) => r.status))).toEqual(
        new Set([StockReservationStatus.RESERVED]),
      );
      expect(await stockOf(productId)).toBe(4);
    });

    it('merges duplicate product lines', async () => {
      const productId = await createProduct(5);

      const result = await service.reserve({
        orderId: newOrderId(),
        items: [
          { productId, quantity: 2 },
          { productId, quantity: 3 },
        ],
      });

      expect(result.items).toEqual([{ productId, quantity: 5 }]);
      expect(await stockOf(productId)).toBe(0);
    });

    it('returns the earlier result when called again for the same order', async () => {
      const productId = await createProduct(5);
      const req = {
        orderId: newOrderId(),
        items: [{ productId, quantity: 2 }],
      };

      const first = await service.reserve(req);
      const again = await service.reserve(req);

      expect(again).toEqual(first);
      expect(await stockOf(productId)).toBe(3);
    });

    it('rejects the same order with different items', async () => {
      const productId = await createProduct(5);
      const orderId = newOrderId();
      await service.reserve({ orderId, items: [{ productId, quantity: 2 }] });

      expect(
        await codeOf(
          service.reserve({ orderId, items: [{ productId, quantity: 3 }] }),
        ),
      ).toBe(GrpcStatus.INVALID_ARGUMENT);
      expect(await stockOf(productId)).toBe(3);
    });

    it('reports unknown products as NOT_FOUND without side effects', async () => {
      const productId = await createProduct(5);

      expect(
        await codeOf(
          service.reserve({
            orderId: newOrderId(),
            items: [
              { productId, quantity: 1 },
              { productId: new Types.ObjectId().toString(), quantity: 1 },
            ],
          }),
        ),
      ).toBe(GrpcStatus.NOT_FOUND);
      expect(await stockOf(productId)).toBe(5);
    });

    it.each([
      ['no items', []],
      [
        'zero quantity',
        [{ productId: new Types.ObjectId().toString(), quantity: 0 }],
      ],
      [
        'fractional quantity',
        [{ productId: new Types.ObjectId().toString(), quantity: 1.5 }],
      ],
      ['invalid product id', [{ productId: 'nope', quantity: 1 }]],
    ])('rejects %s', async (_label, items) => {
      expect(
        await codeOf(service.reserve({ orderId: newOrderId(), items })),
      ).toBe(GrpcStatus.INVALID_ARGUMENT);
    });
  });

  describe('release', () => {
    it('returns the stock and is idempotent', async () => {
      const productId = await createProduct(5);
      const orderId = newOrderId();
      await service.reserve({ orderId, items: [{ productId, quantity: 2 }] });

      const first = await service.release(orderId);
      const again = await service.release(orderId);

      expect(first.status).toBe('RELEASED');
      expect(again.status).toBe('RELEASED');
      expect(await stockOf(productId)).toBe(5);
    });

    it('with no reservation succeeds and blocks a late reserve (tombstone)', async () => {
      const productId = await createProduct(5);
      const orderId = newOrderId();

      const released = await service.release(orderId);
      expect(released).toEqual({ orderId, status: 'RELEASED', items: [] });

      // e.g. the caller timed out on ReserveStock and compensated; the
      // delayed reserve must not take stock for the cancelled order.
      expect(
        await codeOf(
          service.reserve({ orderId, items: [{ productId, quantity: 2 }] }),
        ),
      ).toBe(GrpcStatus.FAILED_PRECONDITION);
      expect(await stockOf(productId)).toBe(5);
    });

    it('gives back exactly what a crashed, half-done reservation took', async () => {
      const taken = await createProduct(5);
      const untouched = await createProduct(5);
      const orderId = newOrderId();
      await reservations.create({
        orderId,
        items: [
          { productId: taken, quantity: 2 },
          { productId: untouched, quantity: 3 },
        ],
        status: StockReservationStatus.RESERVING,
      });
      await products.updateOne(
        { _id: taken },
        { $inc: { stock: -2 }, $addToSet: { pendingReservations: orderId } },
      );

      await service.release(orderId);
      await service.release(orderId);

      expect(await stockOf(taken)).toBe(5);
      expect(await stockOf(untouched)).toBe(5);
      // and the order cannot be reserved afterwards
      expect(
        await codeOf(
          service.reserve({
            orderId,
            items: [
              { productId: taken, quantity: 2 },
              { productId: untouched, quantity: 3 },
            ],
          }),
        ),
      ).toBe(GrpcStatus.FAILED_PRECONDITION);
      expect(await stockOf(taken)).toBe(5);
    });

    it('refuses to release committed stock', async () => {
      const productId = await createProduct(5);
      const orderId = newOrderId();
      await service.reserve({ orderId, items: [{ productId, quantity: 2 }] });
      await service.commit(orderId);

      expect(await codeOf(service.release(orderId))).toBe(
        GrpcStatus.FAILED_PRECONDITION,
      );
      expect(await stockOf(productId)).toBe(3);
    });
  });

  describe('commit', () => {
    it('finalises a reservation and is idempotent', async () => {
      const productId = await createProduct(5);
      const orderId = newOrderId();
      await service.reserve({ orderId, items: [{ productId, quantity: 2 }] });

      expect((await service.commit(orderId)).status).toBe('COMMITTED');
      expect((await service.commit(orderId)).status).toBe('COMMITTED');
      expect(await stockOf(productId)).toBe(3);
      expect(
        (await products.findById(productId).lean())?.pendingReservations,
      ).toEqual([]);
    });

    it('refuses released stock', async () => {
      const productId = await createProduct(5);
      const orderId = newOrderId();
      await service.reserve({ orderId, items: [{ productId, quantity: 2 }] });
      await service.release(orderId);

      expect(await codeOf(service.commit(orderId))).toBe(
        GrpcStatus.FAILED_PRECONDITION,
      );
      expect(await stockOf(productId)).toBe(5);
    });

    it('reports a missing reservation as NOT_FOUND', async () => {
      expect(await codeOf(service.commit(newOrderId()))).toBe(
        GrpcStatus.NOT_FOUND,
      );
    });
  });
});
