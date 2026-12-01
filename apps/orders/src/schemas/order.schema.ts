import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Schema as MongooseSchema } from 'mongoose';

import { OrderStatus, PaymentMethod } from '@app/common/types/order.pb';
import { AddressType } from '@app/common/types/user.pb';

export type OrderDocument = HydratedDocument<Order>;

export enum StockSettlement {
  COMMIT = 'COMMIT',
  RELEASE = 'RELEASE',
}

@Schema({ timestamps: true })
export class OrderItem {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: 'Product' })
  productId: string;

  @Prop({ required: true, trim: true })
  productName: string;

  @Prop({ required: true, min: 1 })
  quantity: number;

  @Prop({
    required: true,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: '{PATH} must be an integer amount of VND',
    },
  })
  originalPrice: number; // VND

  @Prop({ required: true, min: 0, max: 100, default: 0 })
  discount: number;

  @Prop({
    required: true,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: '{PATH} must be an integer amount of VND',
    },
  })
  price: number; // VND, after discount
}

@Schema({ _id: false })
export class ShippingAddress {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  phone: string;

  @Prop({ required: true })
  city: string;

  @Prop({ required: true })
  district: string;

  @Prop({ required: true })
  ward: string;

  @Prop({ required: true })
  street: string;

  @Prop({
    type: String,
    enum: Object.values(AddressType),
    default: AddressType.HOME,
  })
  type: AddressType;
}

@Schema({ timestamps: true })
export class Order {
  @Prop({
    required: true,
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    index: true,
  })
  userId: string;

  @Prop({
    required: true,
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    index: true,
  })
  shopOwnerId: string;

  @Prop({ type: [OrderItem], default: [] })
  items: OrderItem[];

  @Prop({
    required: true,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: '{PATH} must be an integer amount of VND',
    },
  })
  totalAmount: number; // VND

  @Prop({
    type: String,
    required: true,
    enum: Object.values(OrderStatus),
    default: OrderStatus.PENDING,
  })
  status: OrderStatus;

  @Prop({ type: ShippingAddress, required: true })
  shippingAddress: ShippingAddress;

  @Prop({
    type: String,
    required: true,
    enum: Object.values(PaymentMethod),
    default: PaymentMethod.VNPAY,
  })
  paymentMethod: PaymentMethod;

  /** Client-supplied Idempotency-Key, unique per user. */
  @Prop({ required: true, trim: true, maxlength: 255 })
  idempotencyKey: string;

  /** Fingerprint of the create request, to reject key reuse with other data. */
  @Prop({ required: true })
  requestHash: string;

  /** Payment page for the buyer, set when the order starts awaiting payment. */
  @Prop({ type: String })
  paymentUrl?: string;

  @Prop({ type: Date })
  paymentExpiresAt?: Date;

  /**
   * What must happen to the reserved stock now that the saga decided:
   * COMMIT once paid, RELEASE once cancelled. Set in the same update as the
   * status change; `stockSettledAt` is set once products confirmed it, and
   * the sweeper retries until then.
   */
  @Prop({ type: String, enum: Object.values(StockSettlement) })
  stockSettlement?: StockSettlement;

  @Prop({ type: Date })
  stockSettledAt?: Date;

  /** The buyer was charged for an order that is cancelled: refund manually. */
  @Prop({ type: Boolean, default: false })
  refundRequired: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export const OrderItemSchema = SchemaFactory.createForClass(OrderItem);
export const ShippingAddressSchema =
  SchemaFactory.createForClass(ShippingAddress);
export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index({ shopOwnerId: 1, createdAt: -1 });
// Sweeper: orders stuck in a saga step, and stock still to commit/release.
OrderSchema.index({ status: 1, updatedAt: 1 });
OrderSchema.index(
  { stockSettledAt: 1, updatedAt: 1 },
  { partialFilterExpression: { stockSettlement: { $exists: true } } },
);
// One order per (user, Idempotency-Key). Concurrent duplicates fail with E11000.
OrderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);
