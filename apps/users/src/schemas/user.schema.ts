import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, type HydratedDocument } from 'mongoose';


import { UserRole } from '@app/common/enums/user-role.enum';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @Prop({ default: false })
  isActive: boolean;
  @Prop({ type: String })
  codeID?: string;

  @Prop({ type: Date })
  codeExpired?: Date;

  @Prop({ default: 0 })
  activationResendCount: number;

  @Prop({ required: false })
  lastActivationResendAt?: Date;

  @Prop({ required: false, trim: true })
  fullName?: string;

  @Prop({ required: false, trim: true })
  nickname?: string;

  @Prop({ required: false })
  dob_day?: string;

  @Prop({ required: false })
  dob_month?: string;

  @Prop({ required: false })
  dob_year?: string;

  @Prop({ required: false })
  gender?: string;

  @Prop({ required: false })
  nationality?: string;

  @Prop({ required: false })
  phone?: string;

  @Prop({ required: false })
  avatar?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Address',
    required: false,
    index: true,
  })
  defaultAddressId?: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
