import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { isValidObjectId } from 'mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';

import { isDuplicateKeyError } from '@app/common/mongo-errors';
import { runInTransaction } from '@app/common/mongo-transaction';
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

type Reservation = Pick<StockReservation, 'orderId' | 'status' | 'items'>;

/** Thrown inside a transaction to abort it when an item cannot be reserved. */
class StockUnavailableError extends Error {
  constructor(
    readonly productId: string,
    readonly reason: 'insufficient' | 'not_found',
  ) {
    super(
      reason === 'not_found'
        ? `Product ${productId} not found`
        : `Insufficient stock for product ${productId}`,
    );
  }
}

/**
 * Atomic, idempotent stock reservations for the order saga.
 *
 * Stock is only ever decremented by a conditional update
 * `{ stock: { $gte: qty } }`, so it can never go negative, and all items of
 * one order are reserved in a single transaction (all or nothing).
 */
@Injectable()
export class StockReservationService {
  private readonly logger = new Logger(StockReservationService.name);

  constructor(
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
    @InjectModel(StockReservation.name)
    private readonly reservationModel: Model<StockReservationDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async reserve(req: ReserveStockRequest): Promise<StockReservationMessage> {
    const orderId = parseOrderId(req.orderId);
    const items = normalizeItems(req.items);

    const existing = await this.findReservation(orderId);
    if (existing) {
      return this.replayReserve(existing, items);
    }

    // Fast fail without a transaction when stock is clearly short. This read
    // is only an optimisation: the conditional update below is what
    // guarantees stock never goes negative.
    await this.assertAvailable(items);

    try {
      await runInTransaction(this.connection, async (session) => {
        await this.reservationModel.create(
          [{ orderId, items, status: StockReservationStatus.RESERVED }],
          { session },
        );
        for (const item of items) {
          await this.takeStock(item, session);
        }
      });
    } catch (err) {
      if (err instanceof StockUnavailableError) {
        throw new RpcException({
          code:
            err.reason === 'not_found'
              ? GrpcStatus.NOT_FOUND
              : GrpcStatus.FAILED_PRECONDITION,
          message: err.message,
        });
      }
      // A concurrent call for the same order committed first.
      if (isDuplicateKeyError(err)) {
        const winner = await this.findReservation(orderId);
        if (winner) {
          return this.replayReserve(winner, items);
        }
      }
      throw err;
    }

    return toMessage({
      orderId,
      items,
      status: StockReservationStatus.RESERVED,
    });
  }

  async release(rawOrderId: string): Promise<StockReservationMessage> {
    const orderId = parseOrderId(rawOrderId);

    for (let attempt = 1; ; attempt++) {
      try {
        const result = await runInTransaction(this.connection, (session) =>
          this.releaseInTransaction(orderId, session),
        );
        if (result.status === StockReservationStatus.COMMITTED) {
          throw new RpcException({
            code: GrpcStatus.FAILED_PRECONDITION,
            message: `Stock for order ${orderId} is already committed`,
          });
        }
        return toMessage(result);
      } catch (err) {
        // Our tombstone lost a race with a concurrent ReserveStock: retry so
        // we release what it just reserved.
        if (isDuplicateKeyError(err) && attempt < MAX_TOMBSTONE_ATTEMPTS) {
          continue;
        }
        throw err;
      }
    }
  }

  async commit(rawOrderId: string): Promise<StockReservationMessage> {
    const orderId = parseOrderId(rawOrderId);

    const committed = await this.reservationModel
      .findOneAndUpdate(
        { orderId, status: StockReservationStatus.RESERVED },
        { $set: { status: StockReservationStatus.COMMITTED } },
        { new: true },
      )
      .lean()
      .exec();
    if (committed) {
      return toMessage(committed);
    }

    const current = await this.findReservation(orderId);
    if (!current) {
      throw new RpcException({
        code: GrpcStatus.NOT_FOUND,
        message: `No stock reservation for order ${orderId}`,
      });
    }
    if (current.status === StockReservationStatus.RELEASED) {
      throw new RpcException({
        code: GrpcStatus.FAILED_PRECONDITION,
        message: `Stock for order ${orderId} was already released`,
      });
    }
    return toMessage(current); // already COMMITTED: idempotent
  }

  private async assertAvailable(items: StockItem[]): Promise<void> {
    const found = await this.productModel
      .find({ _id: { $in: items.map((i) => i.productId) } }, { stock: 1 })
      .lean()
      .exec();
    const stockById = new Map(found.map((p) => [String(p._id), p.stock]));
    for (const item of items) {
      const stock = stockById.get(item.productId);
      if (stock === undefined) {
        throw new RpcException({
          code: GrpcStatus.NOT_FOUND,
          message: `Product ${item.productId} not found`,
        });
      }
      if (stock < item.quantity) {
        throw new RpcException({
          code: GrpcStatus.FAILED_PRECONDITION,
          message: `Insufficient stock for product ${item.productId}`,
        });
      }
    }
  }

  private async takeStock(
    item: StockItem,
    session: ClientSession,
  ): Promise<void> {
    const result = await this.productModel.updateOne(
      { _id: item.productId, stock: { $gte: item.quantity } },
      { $inc: { stock: -item.quantity } },
      { session },
    );
    if (result.modifiedCount === 1) {
      return;
    }
    const exists = await this.productModel
      .exists({ _id: item.productId })
      .session(session);
    throw new StockUnavailableError(
      item.productId,
      exists ? 'insufficient' : 'not_found',
    );
  }

  private async releaseInTransaction(
    orderId: string,
    session: ClientSession,
  ): Promise<Reservation> {
    // Compare-and-set: only one caller can move RESERVED → RELEASED, so the
    // stock is returned exactly once.
    const released = await this.reservationModel
      .findOneAndUpdate(
        { orderId, status: StockReservationStatus.RESERVED },
        { $set: { status: StockReservationStatus.RELEASED } },
        { new: true, session },
      )
      .lean()
      .exec();

    if (released) {
      for (const item of released.items) {
        await this.productModel.updateOne(
          { _id: item.productId },
          { $inc: { stock: item.quantity } },
          { session },
        );
      }
      return released;
    }

    const current = await this.reservationModel
      .findOne({ orderId })
      .session(session)
      .lean()
      .exec();
    if (current) {
      return current; // already RELEASED or COMMITTED
    }

    // Nothing reserved yet: leave a tombstone so a delayed ReserveStock for
    // this order (e.g. one that timed out on the caller) cannot take stock.
    const tombstone: Reservation = {
      orderId,
      items: [],
      status: StockReservationStatus.RELEASED,
    };
    await this.reservationModel.create([tombstone], { session });
    this.logger.warn(`Released order ${orderId} with no reservation`);
    return tombstone;
  }

  private findReservation(orderId: string): Promise<Reservation | null> {
    return this.reservationModel.findOne({ orderId }).lean().exec();
  }

  private replayReserve(
    existing: Reservation,
    requested: StockItem[],
  ): StockReservationMessage {
    if (existing.status === StockReservationStatus.RELEASED) {
      throw new RpcException({
        code: GrpcStatus.FAILED_PRECONDITION,
        message: `Stock for order ${existing.orderId} was already released`,
      });
    }
    if (!sameItems(existing.items, requested)) {
      throw new RpcException({
        code: GrpcStatus.INVALID_ARGUMENT,
        message: `Order ${existing.orderId} already reserved different items`,
      });
    }
    return toMessage(existing);
  }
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

/**
 * Validates items, merges duplicates and sorts by productId so every
 * transaction touches products in the same order.
 */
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
