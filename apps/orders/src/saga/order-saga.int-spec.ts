/**
 * Saga integration tests: payment events (through a real Kafka broker),
 * compensation, crash recovery and the sweeper, against a real MongoDB
 * replica set. Products and payment gRPC clients are faked in-process.
 *
 * Requires Docker.
 */
import { randomUUID } from 'crypto';

import { Test } from '@nestjs/testing';
import type { INestApplicationContext } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { KafkaJS } from '@confluentinc/kafka-javascript';
import {
  KafkaContainer,
  type StartedKafkaContainer,
} from '@testcontainers/kafka';
import {
  MongoDBContainer,
  type StartedMongoDBContainer,
} from '@testcontainers/mongodb';
import { Types, type Model } from 'mongoose';

import { OrderStatus, PaymentMethod } from '@app/common/types/order.pb';
import { PaymentStatus } from '@app/common/types/payment.pb';
import { OrdersService } from '../orders.service';
import {
  Order,
  OrderSchema,
  StockSettlement,
  type OrderDocument,
} from '../schemas/order.schema';
import {
  ProcessedEvent,
  ProcessedEventSchema,
} from '../schemas/processed-event.schema';
import {
  FakePayments,
  FakeProducts,
  PRODUCT_A,
  SHOP_OWNER_ID,
  fakeUsers,
} from '../../test/fakes';
import { OrderSagaService, type ApplyResult } from './order-saga.service';
import {
  OrderSweeper,
  PAYMENT_GRACE_MS,
  STUCK_AFTER_MS,
} from './order-sweeper';
import { PaymentEventType, type PaymentEvent } from './payment-event';
import { PaymentEventsConsumer } from './payment-events.consumer';

jest.setTimeout(300_000);

const TOPIC = 'payment.events';
const USER_ID = new Types.ObjectId().toString();

async function waitFor(
  condition: () => boolean | Promise<boolean>,
  timeoutMs = 30_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Timed out waiting for condition');
}

describe('Order saga (MongoDB + Kafka integration)', () => {
  let mongo: StartedMongoDBContainer;
  let kafka: StartedKafkaContainer;
  let brokers: string;
  let app: INestApplicationContext;
  let orders: OrdersService;
  let saga: OrderSagaService;
  let sweeper: OrderSweeper;
  let orderModel: Model<OrderDocument>;
  let processedModel: Model<ProcessedEvent>;
  const products = new FakeProducts();
  const payments = new FakePayments();
  let keySeq = 0;

  /** Places an order and returns it awaiting payment. */
  async function placeOrder(): Promise<string> {
    const order = await orders.createOrder({
      userId: USER_ID,
      items: [{ productId: PRODUCT_A, quantity: 2 }],
      paymentMethod: PaymentMethod.VNPAY,
      idempotencyKey: `key-${++keySeq}`,
      clientIp: '203.0.113.9',
    });
    expect(order.status).toBe(OrderStatus.AWAITING_PAYMENT);
    return order.id;
  }

  const event = (
    orderId: string,
    type: PaymentEventType,
    eventId = randomUUID(),
  ): PaymentEvent => ({ eventId, type, orderId, amount: 255_000 });

  const load = async (id: string) => orderModel.findById(id).lean().exec();

  beforeAll(async () => {
    [mongo, kafka] = await Promise.all([
      new MongoDBContainer('mongo:7.0').start(),
      new KafkaContainer('confluentinc/cp-kafka:7.9.1').withKraft().start(),
    ]);
    brokers = `${kafka.getHost()}:${kafka.getMappedPort(9093)}`;

    const admin = new KafkaJS.Kafka({
      kafkaJS: { brokers: [brokers], logLevel: KafkaJS.logLevel.NOTHING },
    }).admin();
    await admin.connect();
    await admin.createTopics({ topics: [{ topic: TOPIC, numPartitions: 3 }] });
    await admin.disconnect();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [
            () => ({
              KAFKA_BROKERS: brokers,
              KAFKA_PAYMENT_EVENTS_TOPIC: TOPIC,
              // Started by hand in the Kafka tests.
              PAYMENT_EVENTS_CONSUMER: 'off',
            }),
          ],
        }),
        MongooseModule.forRoot(
          `${mongo.getConnectionString()}/orders_saga_test?directConnection=true`,
        ),
        MongooseModule.forFeature([
          { name: Order.name, schema: OrderSchema },
          { name: ProcessedEvent.name, schema: ProcessedEventSchema },
        ]),
      ],
      providers: [
        OrdersService,
        OrderSagaService,
        OrderSweeper,
        PaymentEventsConsumer,
        {
          provide: 'PRODUCTS_PACKAGE',
          useValue: { getService: () => products },
        },
        { provide: 'USERS_PACKAGE', useValue: { getService: () => fakeUsers } },
        {
          provide: 'PAYMENTS_PACKAGE',
          useValue: { getService: () => payments },
        },
      ],
    }).compile();

    app = await moduleRef.init();
    orders = app.get(OrdersService);
    saga = app.get(OrderSagaService);
    sweeper = app.get(OrderSweeper);
    orderModel = app.get<Model<OrderDocument>>(getModelToken(Order.name));
    processedModel = app.get<Model<ProcessedEvent>>(
      getModelToken(ProcessedEvent.name),
    );
    await orderModel.syncIndexes();
    await processedModel.createCollection();
  });

  afterAll(async () => {
    await app?.close();
    await Promise.all([mongo?.stop(), kafka?.stop()]);
  });

  beforeEach(async () => {
    await orderModel.deleteMany({});
    await processedModel.deleteMany({});
    products.reset();
    payments.reset();
    jest.restoreAllMocks();
  });

  describe('payment events', () => {
    it('PaymentSucceeded marks the order paid and commits its stock', async () => {
      const id = await placeOrder();

      expect(
        await saga.applyPaymentEvent(
          event(id, PaymentEventType.PaymentSucceeded),
        ),
      ).toBe('applied');

      const order = await load(id);
      expect(order?.status).toBe(OrderStatus.PAID);
      expect(order?.stockSettlement).toBe(StockSettlement.COMMIT);
      expect(order?.stockSettledAt).toBeInstanceOf(Date);
      expect(products.commitCalls).toEqual([id]);
      expect(products.releaseCalls).toEqual([]);
    });

    it('a redelivered event is applied once', async () => {
      const id = await placeOrder();
      const paid = event(id, PaymentEventType.PaymentSucceeded);

      expect(await saga.applyPaymentEvent(paid)).toBe('applied');
      expect(await saga.applyPaymentEvent(paid)).toBe('duplicate');

      expect(await processedModel.countDocuments()).toBe(1);
      expect((await load(id))?.status).toBe(OrderStatus.PAID);
    });

    it('concurrent deliveries of one event apply it exactly once', async () => {
      const id = await placeOrder();
      const paid = event(id, PaymentEventType.PaymentSucceeded);

      const results = await Promise.allSettled(
        Array.from({ length: 10 }, () => saga.applyPaymentEvent(paid)),
      );

      const applied = results.filter(
        (r): r is PromiseFulfilledResult<ApplyResult> =>
          r.status === 'fulfilled' && r.value === 'applied',
      );
      expect(applied).toHaveLength(1);
      expect(await processedModel.countDocuments()).toBe(1);
      expect((await load(id))?.status).toBe(OrderStatus.PAID);
    });

    it.each([PaymentEventType.PaymentFailed, PaymentEventType.PaymentExpired])(
      '%s cancels the order and releases its stock (compensation)',
      async (type) => {
        const id = await placeOrder();

        await saga.applyPaymentEvent(event(id, type));

        const order = await load(id);
        expect(order?.status).toBe(OrderStatus.CANCELLED);
        expect(order?.stockSettledAt).toBeInstanceOf(Date);
        expect(products.releaseCalls).toEqual([id]);
        expect(products.commitCalls).toEqual([]);
      },
    );

    it('a payment for an order that was already cancelled is flagged for refund', async () => {
      const id = await placeOrder();
      await saga.applyPaymentEvent(event(id, PaymentEventType.PaymentExpired));

      await saga.applyPaymentEvent(
        event(id, PaymentEventType.PaymentNeedsRefund),
      );

      const order = await load(id);
      expect(order?.status).toBe(OrderStatus.CANCELLED);
      expect(order?.refundRequired).toBe(true);
      expect(products.commitCalls).toEqual([]);
    });

    it('a late success never resurrects a cancelled order', async () => {
      const id = await placeOrder();
      await saga.applyPaymentEvent(event(id, PaymentEventType.PaymentFailed));

      await saga.applyPaymentEvent(
        event(id, PaymentEventType.PaymentSucceeded),
      );

      const order = await load(id);
      expect(order?.status).toBe(OrderStatus.CANCELLED);
      expect(order?.refundRequired).toBe(true);
    });

    it('if products is down, the order is still paid and the sweeper commits the stock later', async () => {
      const id = await placeOrder();
      products.settleUnavailable = true;

      await saga.applyPaymentEvent(
        event(id, PaymentEventType.PaymentSucceeded),
      );
      expect((await load(id))?.status).toBe(OrderStatus.PAID);
      expect((await load(id))?.stockSettledAt).toBeUndefined();

      products.settleUnavailable = false;
      const report = await sweeper.runOnce(new Date(Date.now() + 60_000));

      expect(report.settled).toBe(1);
      expect((await load(id))?.stockSettledAt).toBeInstanceOf(Date);
      expect(products.commitCalls).toEqual([id]);
    });
  });

  describe('through Kafka', () => {
    const consumers: PaymentEventsConsumer[] = [];

    /** A fresh consumer in the given group, as a separate orders instance would be. */
    async function startConsumer(groupId: string) {
      const consumer = new PaymentEventsConsumer(
        {
          get: (key: string) =>
            ({
              KAFKA_BROKERS: brokers,
              KAFKA_PAYMENT_EVENTS_TOPIC: TOPIC,
              KAFKA_PAYMENT_EVENTS_GROUP_ID: groupId,
            })[key],
        } as never,
        saga,
      );
      consumers.push(consumer);
      await consumer.start();
      return consumer;
    }

    async function publish(e: PaymentEvent) {
      const producer = new KafkaJS.Kafka({
        kafkaJS: { brokers: [brokers], logLevel: KafkaJS.logLevel.NOTHING },
      }).producer();
      await producer.connect();
      await producer.send({
        topic: TOPIC,
        messages: [{ key: e.orderId, value: JSON.stringify(e) }],
      });
      await producer.disconnect();
    }

    afterEach(async () => {
      await Promise.all(
        consumers.splice(0).map((c) => c.onApplicationShutdown()),
      );
    });

    it('a published PaymentSucceeded event pays the order', async () => {
      const id = await placeOrder();
      await startConsumer(`happy-${randomUUID()}`);

      await publish(event(id, PaymentEventType.PaymentSucceeded));

      await waitFor(async () => (await load(id))?.status === OrderStatus.PAID);
      expect(products.commitCalls).toEqual([id]);
    });

    it('a malformed message is skipped without blocking later events', async () => {
      const id = await placeOrder();
      await startConsumer(`poison-${randomUUID()}`);

      const producer = new KafkaJS.Kafka({
        kafkaJS: { brokers: [brokers], logLevel: KafkaJS.logLevel.NOTHING },
      }).producer();
      await producer.connect();
      await producer.send({
        topic: TOPIC,
        messages: [
          { key: id, value: 'not json' },
          {
            key: id,
            value: JSON.stringify(event(id, PaymentEventType.PaymentFailed)),
          },
        ],
      });
      await producer.disconnect();

      await waitFor(
        async () => (await load(id))?.status === OrderStatus.CANCELLED,
      );
    });

    it('crash after the database commit but before the offset commit: the redelivered event is not applied twice', async () => {
      const id = await placeOrder();
      const group = `crash-${randomUUID()}`;
      const paid = event(id, PaymentEventType.PaymentSucceeded);

      // Instance A applies the event, then "crashes" every time before it
      // can commit the Kafka offset.
      const apply = saga.applyPaymentEvent.bind(saga);
      let crashing = true;
      const beforeCrash: ApplyResult[] = [];
      const afterRestart: ApplyResult[] = [];
      // A new group reads the topic from the start, including other tests'
      // events: only this test's event is tracked and crashed on.
      jest.spyOn(saga, 'applyPaymentEvent').mockImplementation(async (e) => {
        const result = await apply(e);
        if (e.eventId !== paid.eventId) return result;
        (crashing ? beforeCrash : afterRestart).push(result);
        if (crashing) throw new Error('simulated crash before offset commit');
        return result;
      });

      const instanceA = await startConsumer(group);
      await publish(paid);
      await waitFor(() => beforeCrash.length > 0);
      await instanceA.onApplicationShutdown();

      // Instance B takes over the partition and gets the event again.
      crashing = false;
      await startConsumer(group);
      await waitFor(() => afterRestart.length > 0, 60_000);

      expect(beforeCrash[0]).toBe('applied');
      expect(afterRestart).toEqual(['duplicate']);
      expect(
        [...beforeCrash, ...afterRestart].filter((r) => r === 'applied'),
      ).toHaveLength(1);
      expect(await processedModel.countDocuments({ _id: paid.eventId })).toBe(
        1,
      );
      const order = await load(id);
      expect(order?.status).toBe(OrderStatus.PAID);
      expect(order?.stockSettledAt).toBeInstanceOf(Date);
      expect(new Set(products.commitCalls.filter((c) => c === id))).toEqual(
        new Set([id]),
      );
    });
  });

  describe('sweeper', () => {
    const later = (ms: number) => new Date(Date.now() + ms + 1_000);

    it('finishes an order stuck between stock and payment when the payment exists', async () => {
      // Orders restarted after CreatePayment succeeded but before saving it.
      payments.createFailure = 'unavailable';
      const order = await orders
        .createOrder({
          userId: USER_ID,
          items: [{ productId: PRODUCT_A, quantity: 1 }],
          paymentMethod: PaymentMethod.VNPAY,
          idempotencyKey: 'stuck-with-payment',
        })
        .catch(() => null);
      expect(order).toBeNull();
      const stuck = await orderModel.findOne().exec();
      payments.createFailure = null;
      await new Promise<void>((resolve) => {
        payments
          .CreatePayment({
            orderId: String(stuck?._id),
            amount: stuck?.totalAmount ?? 0,
            clientIp: '',
          })
          .subscribe({ complete: resolve });
      });

      await sweeper.runOnce(later(STUCK_AFTER_MS));

      const recovered = await load(String(stuck?._id));
      expect(recovered?.status).toBe(OrderStatus.AWAITING_PAYMENT);
      expect(recovered?.paymentUrl).toContain(String(stuck?._id));
    });

    it('cancels an order stuck before payment when no payment was created', async () => {
      payments.createFailure = 'unavailable';
      await orders
        .createOrder({
          userId: USER_ID,
          items: [{ productId: PRODUCT_A, quantity: 1 }],
          paymentMethod: PaymentMethod.VNPAY,
          idempotencyKey: 'stuck-without-payment',
        })
        .catch(() => null);
      const stuck = await orderModel.findOne().lean().exec();
      expect(stuck?.status).toBe(OrderStatus.STOCK_RESERVED);

      // Not yet stuck long enough.
      await sweeper.runOnce(new Date());
      expect((await load(String(stuck?._id)))?.status).toBe(
        OrderStatus.STOCK_RESERVED,
      );

      await sweeper.runOnce(later(STUCK_AFTER_MS));

      expect((await load(String(stuck?._id)))?.status).toBe(
        OrderStatus.CANCELLED,
      );
      expect(products.releaseCalls).toEqual([String(stuck?._id)]);
    });

    it('cancels and releases an order left in PENDING by a crash', async () => {
      const crashed = await orderModel.create({
        userId: USER_ID,
        shopOwnerId: SHOP_OWNER_ID,
        items: [
          {
            productId: PRODUCT_A,
            productName: 'A',
            quantity: 1,
            originalPrice: 100_000,
            discount: 0,
            price: 100_000,
          },
        ],
        totalAmount: 100_000,
        status: OrderStatus.PENDING,
        shippingAddress: {
          name: 'A',
          phone: '0900000000',
          city: 'Ha Noi',
          district: 'HBT',
          ward: 'BK',
          street: '1',
        },
        idempotencyKey: 'crashed',
        requestHash: 'x',
      });

      await sweeper.runOnce(later(STUCK_AFTER_MS));

      expect((await load(crashed.id as string))?.status).toBe(
        OrderStatus.CANCELLED,
      );
      expect(products.releaseCalls).toEqual([crashed.id]);
    });

    it.each([
      [PaymentStatus.SUCCEEDED, OrderStatus.PAID],
      [PaymentStatus.EXPIRED, OrderStatus.CANCELLED],
      [PaymentStatus.FAILED, OrderStatus.CANCELLED],
    ])(
      'settles an order whose %s event was lost by asking the payment service',
      async (paymentStatus, orderStatus) => {
        const id = await placeOrder();
        payments.setStatus(id, paymentStatus);

        await sweeper.runOnce(new Date()); // payment not overdue yet
        expect((await load(id))?.status).toBe(OrderStatus.AWAITING_PAYMENT);

        await sweeper.runOnce(later(15 * 60_000 + PAYMENT_GRACE_MS));

        const order = await load(id);
        expect(order?.status).toBe(orderStatus);
        expect(order?.stockSettledAt).toBeInstanceOf(Date);
      },
    );

    it('leaves a payment that is still pending alone', async () => {
      const id = await placeOrder();

      await sweeper.runOnce(later(15 * 60_000 + PAYMENT_GRACE_MS));

      expect((await load(id))?.status).toBe(OrderStatus.AWAITING_PAYMENT);
    });
  });
});
