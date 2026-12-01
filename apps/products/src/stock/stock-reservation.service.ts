import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { isValidObjectId } from 'mongoose';
import type { Model } from 'mongoose';

import { isDuplicateKeyError } from '@app/common/mongo-errors';
import {
  StockReservationStatus,
  type ReserveStockRequest,
  type StockItem,
  type StockReservation as StockReservationMessage,
} from '@app/common/types/product.pb';
import { Product, type ProductDocument } from '../product.schema';
import {
  StockReservation,
  type StockReservationDocument,
} from './stock-reservation.schema';

const MAX_ORDER_ID_LENGTH = 64;
const MAX_TOMBSTONE_ATTEMPTS = 3;

type Reservation = Pick<
  StockReservation,
  'orderId' | 'status' | 'items' | 'failureReason'
>;

type TakeFailure = { code: GrpcStatus; message: string };

const S = StockReservationStatus;

/**
 * Atomic, idempotent, crash-resumable stock reservations for the order saga.
 *
 * Uses the "pending transactions" pattern instead of multi-document
 * transactions, which abort and retry over and over when many orders hit
 * the same product. Every write touches a single document, so it is atomic:
 *
 *   take one item   { _id, stock ≥ qty, pendingReservations ∌ order }
 *                   → stock -= qty, add order to pendingReservations
 *   give it back    { _id, pendingReservations ∋ order }
 *                   → stock += qty, remove order
 *   make it final   { _id, pendingReservations ∋ order } → remove order
 *
 * The `stock ≥ qty` guard means stock can never go negative, and the
 * pendingReservations marker means each step applies at most once per
 * order, so any call can be repeated or resumed after a crash.
 *
 * One reservation document per order records the outcome:
 * RESERVING → RESERVED → COMMITTED, or → RELEASED.
 */
@Injectable()
export class StockReservationService {
  private readonly logger = new Logger(StockReservationService.name);

  constructor(
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(StockReservation.name)
    private readonly reservationModel: Model<StockReservationDocument>,
  ) {}

  async reserve(req: ReserveStockRequest): Promise<StockReservationMessage> {
    const orderId = parseOrderId(req.orderId);
    const items = normalizeItems(req.items);

    const reservation =
      (await this.findReservation(orderId)) ??
      (await this.createReserving(orderId, items));

    if (reservation.status === S.RELEASED) {
      throw releasedError(reservation);
    }
    if (!sameItems(reservation.items, items)) {
      throw new RpcException({
        code: GrpcStatus.INVALID_ARGUMENT,
        message: `Order ${orderId} already reserved different items`,
      });
    }
    if (reservation.status === S.RESERVING) {
      // New, or an earlier attempt crashed or is still running: (re)apply.
      return this.takeAll(orderId, items);
    }
    return toMessage(reservation); // RESERVED or COMMITTED: replay
  }

  async release(rawOrderId: string): Promise<StockReservationMessage> {
    const orderId = parseOrderId(rawOrderId);

    for (let attempt = 1; ; attempt++) {
      const current = await this.findReservation(orderId);

      if (!current) {
        // Nothing reserved yet: leave a tombstone so a delayed ReserveStock
        // for this order (e.g. one that timed out on the caller) is refused.
        try {
          await this.reservationModel.create({
            orderId,
            items: [],
            status: S.RELEASED,
            failureReason: 'released before reservation',
          });
          this.logger.warn(`Released order ${orderId} with no reservation`);
          return { orderId, status: S.RELEASED, items: [] };
        } catch (err) {
          // A ReserveStock created it first: release what it reserves.
          if (isDuplicateKeyError(err) && attempt < MAX_TOMBSTONE_ATTEMPTS) {
            continue;
          }
          throw err;
        }
      }

      // Mark RELEASED first (compare-and-set) so an in-flight reserve stops
      // and cleans up after itself, then give back whatever is still held.
      await this.reservationModel.updateOne(
        { orderId, status: { $in: [S.RESERVING, S.RESERVED] } },
        { $set: { status: S.RELEASED } },
      );
      const after = await this.findReservation(orderId);
      if (after?.status === S.COMMITTED) {
        throw new RpcException({
          code: GrpcStatus.FAILED_PRECONDITION,
          message: `Stock for order ${orderId} is already committed`,
        });
      }
      await this.giveBackAll(orderId, current.items);
      return toMessage({ ...current, status: S.RELEASED });
    }
  }

  async commit(rawOrderId: string): Promise<StockReservationMessage> {
    const orderId = parseOrderId(rawOrderId);

    await this.reservationModel.updateOne(
      { orderId, status: S.RESERVED },
      { $set: { status: S.COMMITTED } },
    );
    const current = await this.findReservation(orderId);

    if (!current) {
      throw new RpcException({
        code: GrpcStatus.NOT_FOUND,
        message: `No stock reservation for order ${orderId}`,
      });
    }
    if (current.status === S.RELEASED) {
      throw releasedError(current);
    }
    if (current.status === S.RESERVING) {
      throw new RpcException({
        code: GrpcStatus.FAILED_PRECONDITION,
        message: `Stock for order ${orderId} is not fully reserved yet`,
      });
    }

    // COMMITTED: drop the pending markers; the units stay sold. Repeatable.
    await Promise.all(
      current.items.map((item) =>
        this.productModel.updateOne(
          { _id: item.productId, pendingReservations: orderId },
          { $pull: { pendingReservations: orderId } },
        ),
      ),
    );
    return toMessage(current);
  }

  /** Creates the RESERVING document, or returns the one a racer created. */
  private async createReserving(
    orderId: string,
    items: StockItem[],
  ): Promise<Reservation> {
    try {
      await this.reservationModel.create({
        orderId,
        items,
        status: S.RESERVING,
      });
      return { orderId, items, status: S.RESERVING };
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        const winner = await this.findReservation(orderId);
        if (winner) return winner;
      }
      throw err;
    }
  }

  /** Takes every item (skipping ones already taken), then marks RESERVED. */
  private async takeAll(
    orderId: string,
    items: StockItem[],
  ): Promise<StockReservationMessage> {
    for (const item of items) {
      const failure = await this.takeOne(orderId, item);
      if (failure) {
        await this.reservationModel.updateOne(
          { orderId, status: S.RESERVING },
          { $set: { status: S.RELEASED, failureReason: failure.message } },
        );
        await this.giveBackAll(orderId, items);
        throw new RpcException(failure);
      }
    }

    const done = await this.reservationModel.updateOne(
      { orderId, status: S.RESERVING },
      { $set: { status: S.RESERVED } },
    );
    if (done.modifiedCount === 1) {
      return { orderId, items, status: S.RESERVED };
    }

    // A concurrent call finished first, or a release arrived while we were
    // taking items: then give back anything we took after that release.
    const current = await this.findReservation(orderId);
    if (!current) {
      throw new Error(`Reservation for order ${orderId} disappeared`);
    }
    if (current.status === S.RELEASED) {
      await this.giveBackAll(orderId, items);
      throw releasedError(current);
    }
    return toMessage(current);
  }

  /** Takes one item at most once for this order; returns why it failed. */
  private async takeOne(
    orderId: string,
    item: StockItem,
  ): Promise<TakeFailure | null> {
    const taken = await this.productModel.updateOne(
      {
        _id: item.productId,
        stock: { $gte: item.quantity },
        pendingReservations: { $ne: orderId },
      },
      {
        $inc: { stock: -item.quantity },
        $addToSet: { pendingReservations: orderId },
      },
    );
    if (taken.modifiedCount === 1) {
      return null;
    }

    const product = await this.productModel
      .findById(item.productId, { pendingReservations: 1 })
      .lean()
      .exec();
    if (!product) {
      return {
        code: GrpcStatus.NOT_FOUND,
        message: `Product ${item.productId} not found`,
      };
    }
    if ((product.pendingReservations ?? []).includes(orderId)) {
      return null; // taken by an earlier attempt for this order
    }
    return {
      code: GrpcStatus.FAILED_PRECONDITION,
      message: `Insufficient stock for product ${item.productId}`,
    };
  }

  /** Returns every unit this order still holds. Repeatable. */
  private async giveBackAll(orderId: string, items: StockItem[]) {
    await Promise.all(
      items.map((item) =>
        this.productModel.updateOne(
          { _id: item.productId, pendingReservations: orderId },
          {
            $inc: { stock: item.quantity },
            $pull: { pendingReservations: orderId },
          },
        ),
      ),
    );
  }

  private findReservation(orderId: string): Promise<Reservation | null> {
    return this.reservationModel.findOne({ orderId }).lean().exec();
  }
}

function releasedError(reservation: Reservation): RpcException {
  const reason = reservation.failureReason;
  return new RpcException({
    code: GrpcStatus.FAILED_PRECONDITION,
    message: reason?.startsWith('Insufficient stock')
      ? reason
      : `Stock for order ${reservation.orderId} was already released`,
  });
}

function parseOrderId(raw: string | undefined): string {
  const orderId = raw?.trim();
  if (!orderId || orderId.length > MAX_ORDER_ID_LENGTH) {
    throw new RpcException({
      code: GrpcStatus.INVALID_ARGUMENT,
      message: `orderId is required (1-${MAX_ORDER_ID_LENGTH} characters)`,
    });
  }
  return orderId;
}

/** Validates items, merges duplicate lines and sorts by productId. */
export function normalizeItems(items: StockItem[] | undefined): StockItem[] {
  if (!items || items.length === 0) {
    throw new RpcException({
      code: GrpcStatus.INVALID_ARGUMENT,
      message: 'At least one item is required',
    });
  }
  const totals = new Map<string, number>();
  for (const { productId, quantity } of items) {
    if (!isValidObjectId(productId)) {
      throw new RpcException({
        code: GrpcStatus.INVALID_ARGUMENT,
        message: `Invalid product id: ${productId}`,
      });
    }
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new RpcException({
        code: GrpcStatus.INVALID_ARGUMENT,
        message: `Quantity must be a positive integer for product ${productId}`,
      });
    }
    totals.set(productId, (totals.get(productId) ?? 0) + quantity);
  }
  return [...totals]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([productId, quantity]) => ({ productId, quantity }));
}

function sameItems(a: StockItem[], b: StockItem[]): boolean {
  const key = (items: StockItem[]) =>
    items
      .map((i) => `${String(i.productId)}:${i.quantity}`)
      .sort()
      .join(',');
  return key(a) === key(b);
}

function toMessage(r: Reservation): StockReservationMessage {
  return {
    orderId: r.orderId,
    status: r.status,
    items: r.items.map((i) => ({
      productId: String(i.productId),
      quantity: i.quantity,
    })),
  };
}
