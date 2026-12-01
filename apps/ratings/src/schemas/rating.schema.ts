import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Schema as MongooseSchema } from 'mongoose';

export type RatingDocument = HydratedDocument<Rating>;

@Schema({ timestamps: true })
export class Rating {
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
    ref: 'Product',
    index: true,
  })
  productId: string;

  @Prop({
    required: false,
    type: MongooseSchema.Types.ObjectId,
    ref: 'Order',
  })
  orderId?: string;

  @Prop({ required: true, min: 1, max: 5 })
  stars: number;

  @Prop()
  comment?: string;

  @Prop({ type: [String], default: [] })
  images?: string[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const RatingSchema = SchemaFactory.createForClass(Rating);

RatingSchema.index({ userId: 1, productId: 1, orderId: 1 }, { unique: true });
RatingSchema.index({ productId: 1, createdAt: -1 });
