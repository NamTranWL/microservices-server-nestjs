import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Schema as MongooseSchema } from 'mongoose';

import { StockReservationStatus } from '@app/common/types/product.pb';

@Schema({ _id: false })
export class ReservedItem {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: 'Product' })
  productId: string;

  @Prop({
    required: true,
    min: 1,
    validate: { validator: Number.isSafeInteger },
  })
  quantity: number;
}

export const ReservedItemSchema = SchemaFactory.createForClass(ReservedItem);

/**
 * Stock held for one order. Exactly one document per order:
 *   RESERVING → items are being taken from the products (resumable)
 *   RESERVED  → every item has been taken
 *   RELEASED  → stock was given back, the reservation failed, or a
 *               tombstone (released before anything was reserved)
 *   COMMITTED → the order was paid; the stock is sold
 */
@Schema({ collection: 'stock_reservations', timestamps: true })
export class StockReservation {
  @Prop({ required: true, unique: true, trim: true })
  orderId: string;

  @Prop({ type: [ReservedItemSchema], default: [] })
  items: ReservedItem[];

  @Prop({
    type: String,
    required: true,
    enum: Object.values(StockReservationStatus),
  })
  status: StockReservationStatus;

  /** Why a reservation ended up RELEASED without being reserved. */
  @Prop({ type: String })
  failureReason?: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export type StockReservationDocument = HydratedDocument<StockReservation>;

export const StockReservationSchema =
  SchemaFactory.createForClass(StockReservation);
