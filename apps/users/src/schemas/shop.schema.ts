import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from 'mongoose';

import { ShopStatus } from '@app/common/types/user.pb';

export type ShopDocument = HydratedDocument<Shop>;

@Schema({ timestamps: true })
export class Shop {
  @Prop({ required: true })
  shopName: string;

  @Prop({ required: true })
  bussinessEmail: string;

  @Prop({ required: true })
  warehouseAddress: string;    

  @Prop({ enum: Object.values(ShopStatus), default: ShopStatus.PENDING })
  status: ShopStatus;

  @Prop({ required: true })
  logo: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  ownerId: string;

  createdAt?: Date;
  updatedAt?: Date;
}   

export const ShopSchema = SchemaFactory.createForClass(Shop);