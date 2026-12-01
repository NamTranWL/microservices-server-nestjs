import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * Inbox of payment events already applied. Written in the same transaction
 * as the order change, so an event redelivered by Kafka is applied once.
 */
@Schema({
  collection: 'processed_events',
  timestamps: { createdAt: 'processedAt', updatedAt: false },
})
export class ProcessedEvent {
  /** The event's eventId. */
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ required: true })
  type: string;

  @Prop({ required: true })
  orderId: string;

  processedAt?: Date;
}

export type ProcessedEventDocument = HydratedDocument<ProcessedEvent>;

export const ProcessedEventSchema =
  SchemaFactory.createForClass(ProcessedEvent);
