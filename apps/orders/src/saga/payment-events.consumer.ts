import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KafkaJS } from '@confluentinc/kafka-javascript';

import { OrderSagaService } from './order-saga.service';
import { parsePaymentEvent } from './payment-event';

export const PAYMENT_EVENTS_GROUP_ID = 'orders-payment-saga';
const MAX_ATTEMPTS = 5;
const BASE_BACKOFF_MS = 200;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Consumes payment events and advances the saga. Offsets are committed by
 * hand, only after the event was applied: a crash in between redelivers the
 * event, which the processed_events inbox turns into a no-op.
 */
@Injectable()
export class PaymentEventsConsumer
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PaymentEventsConsumer.name);
  private consumer?: KafkaJS.Consumer;

  constructor(
    private readonly config: ConfigService,
    private readonly saga: OrderSagaService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get<string>('PAYMENT_EVENTS_CONSUMER') === 'off') {
      this.logger.warn('Payment events consumer is disabled');
      return;
    }
    // Do not block startup on Kafka; the client keeps reconnecting.
    void this.start().catch((err: unknown) =>
      this.logger.error('Payment events consumer failed to start', String(err)),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.consumer?.disconnect();
  }

  async start(): Promise<void> {
    const brokers = (
      this.config.get<string>('KAFKA_BROKERS') ?? 'localhost:9092'
    ).split(',');
    const topic =
      this.config.get<string>('KAFKA_PAYMENT_EVENTS_TOPIC') ?? 'payment.events';

    const kafka = new KafkaJS.Kafka({
      kafkaJS: {
        brokers,
        clientId: 'orders',
        logLevel: KafkaJS.logLevel.WARN,
      },
    });
    const consumer = kafka.consumer({
      kafkaJS: {
        groupId:
          this.config.get<string>('KAFKA_PAYMENT_EVENTS_GROUP_ID') ??
          PAYMENT_EVENTS_GROUP_ID,
        autoCommit: false,
        fromBeginning: true,
      },
    });
    this.consumer = consumer;

    await consumer.connect();
    await consumer.subscribe({ topics: [topic] });
    await consumer.run({
      partitionsConsumedConcurrently: 3,
      eachMessage: async ({ topic: t, partition, message }) => {
        await this.handle(message.value);
        await consumer.commitOffsets([
          {
            topic: t,
            partition,
            offset: (BigInt(message.offset) + 1n).toString(),
          },
        ]);
      },
    });
    this.logger.log(`Consuming ${topic} from ${brokers.join(',')}`);
  }

  /** Applies one message, retrying transient failures; throws if it cannot. */
  async handle(value: Buffer | null): Promise<void> {
    const event = value ? parsePaymentEvent(value.toString('utf8')) : null;
    if (!event) {
      // Retrying cannot fix a malformed message; skip it so it does not
      // block the partition.
      this.logger.error(
        `Skipping malformed payment event: ${value?.toString('utf8').slice(0, 200) ?? 'null'}`,
      );
      return;
    }
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await this.saga.applyPaymentEvent(event);
        this.logger.log(
          `${event.type} for order ${event.orderId}: ${result} (${event.eventId})`,
        );
        return;
      } catch (err) {
        if (attempt >= MAX_ATTEMPTS) {
          throw err; // not committed: Kafka redelivers it later
        }
        this.logger.warn(
          `Applying ${event.type} for order ${event.orderId} failed (attempt ${attempt}): ${String(err)}`,
        );
        await sleep(BASE_BACKOFF_MS * 2 ** (attempt - 1));
      }
    }
  }
}
