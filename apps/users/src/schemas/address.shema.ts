import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, type HydratedDocument } from 'mongoose';

import { AddressType } from '@app/common/types/user.pb';

export type AddressDocument = HydratedDocument<Address>;

@Schema({ timestamps: true })
export class Address {
  @Prop({ required: true })
  name: string;

  @Prop({
    required: true,
    trim: true,
    match: /^(0|\+84)[0-9]{9,10}$/,
    message: 'Phone number must be a valid Vietnamese phone number',
  })
  phone: string;

  @Prop({ required: true })
  city: string;

  @Prop({ required: true })
  district: string;

  @Prop({ required: true })
  ward: string;

  @Prop({ required: true })
  street: string;

  @Prop({ enum: Object.values(AddressType), default: AddressType.HOME })
  type: AddressType;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  userId: string;
}

export const AddressSchema = SchemaFactory.createForClass(Address);
