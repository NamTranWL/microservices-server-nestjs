import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Interval } from '@nestjs/schedule';
import type { Model } from 'mongoose';

import { OrderStatus } from '@app/common/types/order.pb';
import { extractGrpcMessage } from '@app/common/grpc-error.util';
import { Order, type OrderDocument } from '../schemas/order.schema';
import { OrderSagaService } from './order-saga.service';

/** An order this long in PENDING/STOCK_RESERVED is no longer in flight. */
export const STUCK_AFTER_MS = 2 * 60_000;
/** Wait this long past payment expiry before asking the payment service. */
export const PAYMENT_GRACE_MS = 15 * 60_000;
/** Give the normal path this long to settle stock before retrying it. */
export const SETTLE_AFTER_MS = 30_000;

const SWEEP_INTERVAL_MS = 30_000;
const BATCH = 50;

export interface SweepReport {
  recovered: number;
  reconciled: number;
  settled: number;
  failed: number;
}

/**
 * Background recovery for the saga. Safe to run on several instances at
 * once: everything it calls is idempotent and compare-and-set.
 */
@Injectable()
export class OrderSweeper {
  private readonly logger = new Logger(OrderSweeper.name);
  private running = false;

  constructor(
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    private readonly saga: OrderSagaService,
  ) {}

  @Interval('order-saga-sweeper', SWEEP_INTERVAL_MS)
  async scheduled(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const report = await this.runOnce();
      if (report.recovered + report.reconciled + report.settled > 0) {
        this.logger.log(`Sweep: ${JSON.stringify(report)}`);
      }
    } catch (err) {
      this.logger.error('Sweep failed', String(err));
    } finally {
      this.running = false;
    }
  }

  async runOnce(now: Date = new Date()): Promise<SweepReport> {
    const report: SweepReport = {
      recovered: 0,
      reconciled: 0,
      settled: 0,
      failed: 0,
    };

    const stuck = await this.orderModel
      .find({
        status: { $in: [OrderStatus.PENDING, OrderStatus.STOCK_RESERVED] },
        updatedAt: { $lt: new Date(now.getTime() - STUCK_AFTER_MS) },
      })
      .limit(BATCH)
      .exec();
    for (const order of stuck) {
      await this.attempt(report, 'recovered', order, () =>
        this.saga.recoverStuck(order),
      );
    }

    const overdue = await this.orderModel
      .find({
        status: OrderStatus.AWAITING_PAYMENT,
        paymentExpiresAt: { $lt: new Date(now.getTime() - PAYMENT_GRACE_MS) },
      })
      .limit(BATCH)
      .exec();
    for (const order of overdue) {
      await this.attempt(report, 'reconciled', order, () =>
        this.saga.reconcilePayment(order),
      );
    }

    const unsettled = await this.orderModel
      .find({
        stockSettlement: { $exists: true },
        stockSettledAt: { $exists: false },
        updatedAt: { $lt: new Date(now.getTime() - SETTLE_AFTER_MS) },
      })
      .limit(BATCH)
      .exec();
    for (const order of unsettled) {
      await this.attempt(report, 'settled', order, () =>
        this.saga.settleStock(order._id.toString()),
      );
    }

    return report;
  }

  private async attempt(
    report: SweepReport,
    counter: 'recovered' | 'reconciled' | 'settled',
    order: OrderDocument,
    step: () => Promise<unknown>,
  ): Promise<void> {
    try {
      await step();
      report[counter]++;
    } catch (err) {
      report.failed++;
      this.logger.warn(
        `Sweeper could not handle order ${order._id.toString()} (${order.status}): ${extractGrpcMessage(err) ?? String(err)}`,
      );
    }
  }
}
