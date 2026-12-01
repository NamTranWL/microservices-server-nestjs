import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Schema as MongooseSchema } from 'mongoose';

export type ProductDocument = HydratedDocument<Product>;

@Schema({ timestamps: true })
export class Product {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true })
  description: string;

  @Prop({
    required: true,
    min: 0,
    validate: {
      validator: Number.isSafeInteger,
      message: '{PATH} must be an integer amount of VND',
    },
  })
  price: number; // VND

  @Prop({ required: true, trim: true, index: true })
  category: string;

  @Prop({ required: true, min: 0, default: 0 })
  stock: number;

  @Prop({ type: [String], default: [] })
  images: string[];

  @Prop({ type: String })
  thumbnailUrl: string;

  @Prop({
    required: true,
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    index: true,
  })
  shopOwnerId: string;

  @Prop({ min: 0, max: 5, default: 0 })
  rating: number;

  @Prop({ min: 0, max: 100, default: 0 })
  discount: number;

  /**
   * Order ids whose stock reservation currently holds units of this product.
   * Makes each reservation step idempotent (see StockReservationService).
   */
  @Prop({ type: [String], default: [] })
  pendingReservations: string[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const ProductSchema = SchemaFactory.createForClass(Product);

// Create compound indexes for common queries
ProductSchema.index({ category: 1, price: 1 });
ProductSchema.index({ shopOwnerId: 1, createdAt: -1 });
