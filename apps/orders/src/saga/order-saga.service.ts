import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import type { ClientGrpc } from '@nestjs/microservices';
import type { ClientSession, Connection, Model, Types } from 'mongoose';

import { OrderStatus } from '@app/common/types/order.pb';
import type { ProductsServiceClient } from '@app/common/types/product.pb';
import {
  PAYMENT_SERVICE_NAME,
  PaymentStatus,
  type Payment,
  type PaymentServiceClient,
} from '@app/common/types/payment.pb';
import { callGrpc, isDefiniteRejection } from '@app/common/grpc-call';
import {
  extractGrpcCode,
  extractGrpcMessage,
} from '@app/common/grpc-error.util';
import { isDuplicateKeyError } from '@app/common/mongo-errors';
import { canTransition } from '../order-state-machine';
import {
  Order,
  StockSettlement,
  type OrderDocument,
} from '../schemas/order.schema';
import { ProcessedEvent } from '../schemas/processed-event.schema';
import { PaymentEventType, type PaymentEvent } from './payment-event';

export type ApplyResult = 'applied' | 'duplicate';

/** The fields a saga step sets together with the new status. */
type OrderMove = { status: OrderStatus } & Partial<
  Pick<Order, 'paymentUrl' | 'paymentExpiresAt' | 'stockSettlement'>
>;

/**
 * Orchestrates the order saga:
 *
 *   PENDING ─ReserveStock→ STOCK_RESERVED ─CreatePayment→ AWAITING_PAYMENT
 *     ─PaymentSucceeded→ PAID (then CommitStock)
 *     ─PaymentFailed/Expired→ CANCELLED (then ReleaseStock: compensation)
 *
 * Every step is idempotent (products and payments dedupe by orderId) and
 * every status change is compare-and-set, so a step can be retried by the
 * client (same Idempotency-Key), the Kafka consumer (redelivery) or the
 * sweeper (crash recovery) without double effects.
 */
@Injectable()
export class OrderSagaService implements OnModuleInit {
  private readonly logger = new Logger(OrderSagaService.name);
  private products: ProductsServiceClient;
  private payments: PaymentServiceClient;

  constructor(
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @InjectModel(ProcessedEvent.name)
    private readonly processedModel: Model<ProcessedEvent>,
    @InjectConnection() private readonly connection: Connection,
    @Inject('PRODUCTS_PACKAGE') private readonly productsClient: ClientGrpc,
    @Inject('PAYMENTS_PACKAGE') private readonly paymentsClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.products =
      this.productsClient.getService<ProductsServiceClient>('ProductsService');
    this.payments =
      this.paymentsClient.getService<PaymentServiceClient>(
        PAYMENT_SERVICE_NAME,
      );
  }

  /** Runs the remaining synchronous steps (reserve, then payment). */
  async advance(
    order: OrderDocument,
    clientIp: string | undefined,
  ): Promise<OrderDocument> {
    let current = order;
    if (current.status === OrderStatus.PENDING) {
      current = await this.reserveStock(current);
    }
    if (current.status === OrderStatus.STOCK_RESERVED) {
      current = await this.startPayment(current, clientIp);
    }
    return current;
  }

  /**
   * Step 1. On any failure the order is cancelled and the stock released:
   * after a timeout we cannot know whether products reserved it, and the
   * release also blocks a reservation that arrives late.
   */
  async reserveStock(order: OrderDocument): Promise<OrderDocument> {
    const orderId = order._id.toString();
    try {
      await callGrpc(
        this.products.ReserveStock({
          orderId,
          items: order.items.map((i) => ({
            productId: String(i.productId),
            quantity: i.quantity,
          })),
        }),
      );
    } catch (err) {
      await this.cancel(order._id, OrderStatus.PENDING);
      await this.settleStockQuietly(orderId);
      const outOfStock = isDefiniteRejection(err);
      throw new RpcException({
        code: outOfStock ? status.FAILED_PRECONDITION : status.ABORTED,
        message: `Failed to reserve stock: ${extractGrpcMessage(err) ?? 'Unknown error'}`,
      });
    }
    return this.moveOrReload(order._id, OrderStatus.PENDING, {
      status: OrderStatus.STOCK_RESERVED,
    });
  }

  /**
   * Step 2. A refused payment cancels the order and releases its stock. If
   * the payment service did not answer, the payment may exist: the order
   * stays STOCK_RESERVED so a retry (same Idempotency-Key) or the sweeper
   * finishes the step.
   */
  async startPayment(
    order: OrderDocument,
    clientIp: string | undefined,
  ): Promise<OrderDocument> {
    const orderId = order._id.toString();
    let payment: Payment;
    try {
      payment = await callGrpc(
        this.payments.CreatePayment({
          orderId,
          amount: order.totalAmount,
          clientIp: clientIp ?? '',
        }),
      );
    } catch (err) {
      if (isDefiniteRejection(err)) {
        await this.cancel(order._id, OrderStatus.STOCK_RESERVED);
        await this.settleStockQuietly(orderId);
        throw new RpcException({
          code: status.FAILED_PRECONDITION,
          message: `Payment was refused: ${extractGrpcMessage(err) ?? 'Unknown error'}`,
        });
      }
      this.logger.warn(
        `CreatePayment for order ${orderId} did not complete: ${extractGrpcMessage(err) ?? String(err)}`,
      );
      throw new RpcException({
        code: status.UNAVAILABLE,
        message:
          'Payment service is unavailable; retry with the same Idempotency-Key',
      });
    }
    return this.awaitPayment(order._id, payment);
  }

  /**
   * Applies a payment event exactly once: the inbox insert and the order
   * change share one transaction, so a redelivered event is a no-op. The
   * stock step runs afterwards and is retried by the sweeper if it fails.
   */
  async applyPaymentEvent(event: PaymentEvent): Promise<ApplyResult> {
    let result: ApplyResult = 'applied';
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.processedModel.create(
          [{ _id: event.eventId, type: event.type, orderId: event.orderId }],
          { session },
        );
        await this.applyOutcome(event.orderId, event.type, session);
      });
    } catch (err) {
      // A duplicate key aborts the transaction, so nothing else was written.
      if (!isDuplicateKeyError(err)) {
        throw err;
      }
      result = 'duplicate';
    } finally {
      await session.endSession();
    }
    // Also on duplicates: the first delivery may have crashed before this.
    await this.settleStockQuietly(event.orderId);
    return result;
  }

  /**
   * Commits (paid) or releases (cancelled) the order's stock if that is
   * still outstanding. Idempotent; returns whether stock is now settled.
   */
  async settleStock(orderId: string): Promise<boolean> {
    const order = await this.orderModel.findById(orderId).lean().exec();
    if (!order?.stockSettlement) {
      return false;
    }
    if (order.stockSettledAt) {
      return true;
    }
    const call =
      order.stockSettlement === StockSettlement.COMMIT
        ? this.products.CommitStock({ orderId })
        : this.products.ReleaseStock({ orderId });
    await callGrpc(call);
    await this.orderModel.updateOne(
      { _id: orderId, stockSettledAt: { $exists: false } },
      { $set: { stockSettledAt: new Date() } },
    );
    return true;
  }

  /**
   * Recovers an order stuck in PENDING or STOCK_RESERVED, e.g. after the
   * orders service restarted mid-saga. Never creates a payment: if none
   * exists the buyer never got a payment link, so the order is cancelled.
   */
  async recoverStuck(order: OrderDocument): Promise<void> {
    const orderId = order._id.toString();
    if (order.status === OrderStatus.PENDING) {
      if (await this.cancel(order._id, OrderStatus.PENDING)) {
        this.logger.warn(`Cancelled order ${orderId} stuck in PENDING`);
      }
      await this.settleStock(orderId);
      return;
    }
    if (order.status !== OrderStatus.STOCK_RESERVED) {
      return;
    }
    const payment = await this.findPayment(orderId);
    if (payment) {
      await this.awaitPayment(order._id, payment);
      return;
    }
    if (await this.cancel(order._id, OrderStatus.STOCK_RESERVED)) {
      this.logger.warn(`Cancelled order ${orderId}: no payment was created`);
    }
    await this.settleStock(orderId);
  }

  /**
   * Safety net for lost payment events: asks the payment service about an
   * order whose payment should have finished by now.
   */
  async reconcilePayment(order: OrderDocument): Promise<void> {
    const orderId = order._id.toString();
    const payment = await this.findPayment(orderId);
    if (!payment || payment.status === PaymentStatus.PENDING) {
      return;
    }
    const outcome =
      payment.status === PaymentStatus.SUCCEEDED
        ? PaymentEventType.PaymentSucceeded
        : payment.status === PaymentStatus.NEEDS_REFUND
          ? PaymentEventType.PaymentNeedsRefund
          : PaymentEventType.PaymentFailed;
    await this.applyOutcome(orderId, outcome);
    if (outcome === PaymentEventType.PaymentNeedsRefund) {
      await this.cancel(order._id, OrderStatus.AWAITING_PAYMENT);
    }
    await this.settleStock(orderId);
  }

  private async applyOutcome(
    orderId: string,
    type: PaymentEventType,
    session?: ClientSession,
  ): Promise<void> {
    const options = session ? { session } : {};
    switch (type) {
      case PaymentEventType.PaymentSucceeded: {
        const paid = await this.orderModel.updateOne(
          { _id: orderId, status: OrderStatus.AWAITING_PAYMENT },
          {
            $set: {
              status: OrderStatus.PAID,
              stockSettlement: StockSettlement.COMMIT,
            },
          },
          options,
        );
        if (paid.modifiedCount === 0) {
          await this.flagRefundIfCancelled(orderId, options);
        }
        return;
      }
      case PaymentEventType.PaymentFailed:
      case PaymentEventType.PaymentExpired:
        await this.orderModel.updateOne(
          {
            _id: orderId,
            status: {
              $in: [OrderStatus.STOCK_RESERVED, OrderStatus.AWAITING_PAYMENT],
            },
          },
          {
            $set: {
              status: OrderStatus.CANCELLED,
              stockSettlement: StockSettlement.RELEASE,
            },
          },
          options,
        );
        return;
      case PaymentEventType.PaymentNeedsRefund:
        this.logger.error(
          `Order ${orderId} was paid after its payment expired: refund required`,
        );
        await this.orderModel.updateOne(
          { _id: orderId },
          { $set: { refundRequired: true } },
          options,
        );
        return;
    }
  }

  private async flagRefundIfCancelled(
    orderId: string,
    options: { session?: ClientSession },
  ): Promise<void> {
    const flagged = await this.orderModel.updateOne(
      { _id: orderId, status: OrderStatus.CANCELLED },
      { $set: { refundRequired: true } },
      options,
    );
    if (flagged.matchedCount > 0) {
      this.logger.error(
        `Order ${orderId} was paid but is cancelled: refund required`,
      );
    }
  }

  private async awaitPayment(
    id: Types.ObjectId,
    payment: Payment,
  ): Promise<OrderDocument> {
    return this.moveOrReload(id, OrderStatus.STOCK_RESERVED, {
      status: OrderStatus.AWAITING_PAYMENT,
      paymentUrl: payment.paymentUrl,
      paymentExpiresAt: new Date(payment.expiresAt),
    });
  }

  private async findPayment(orderId: string): Promise<Payment | null> {
    try {
      return await callGrpc(this.payments.GetPayment({ orderId }));
    } catch (err) {
      if (extractGrpcCode(err) === status.NOT_FOUND) {
        return null;
      }
      throw err;
    }
  }

  /** CANCELLED via compare-and-set; the stock must then be released. */
  private async cancel(
    id: Types.ObjectId,
    from: OrderStatus,
  ): Promise<boolean> {
    const cancelled = await this.move(id, from, {
      status: OrderStatus.CANCELLED,
      stockSettlement: StockSettlement.RELEASE,
    });
    return cancelled !== null;
  }

  private async settleStockQuietly(orderId: string): Promise<void> {
    try {
      await this.settleStock(orderId);
    } catch (err) {
      this.logger.warn(
        `Stock for order ${orderId} not settled yet, the sweeper will retry: ${extractGrpcMessage(err) ?? String(err)}`,
      );
    }
  }

  /** Compare-and-set on the status; null if another writer moved it first. */
  private move(
    id: Types.ObjectId,
    from: OrderStatus,
    set: OrderMove,
  ): Promise<OrderDocument | null> {
    if (!canTransition(from, set.status)) {
      throw new Error(`Illegal order transition ${from} -> ${set.status}`);
    }
    return this.orderModel
      .findOneAndUpdate({ _id: id, status: from }, { $set: set }, { new: true })
      .exec();
  }

  private async moveOrReload(
    id: Types.ObjectId,
    from: OrderStatus,
    set: OrderMove,
  ): Promise<OrderDocument> {
    const moved = await this.move(id, from, set);
    if (moved) {
      return moved;
    }
    const current = await this.orderModel.findById(id).exec();
    if (!current) {
      throw new Error(`Order ${id.toString()} disappeared`);
    }
    return current;
  }
}
