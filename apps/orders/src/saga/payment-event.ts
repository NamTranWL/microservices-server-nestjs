import { isValidObjectId } from 'mongoose';

/** Event published by the payment service on the payment events topic. */
export enum PaymentEventType {
  PaymentSucceeded = 'PaymentSucceeded',
  PaymentFailed = 'PaymentFailed',
  PaymentExpired = 'PaymentExpired',
  PaymentNeedsRefund = 'PaymentNeedsRefund',
}

export interface PaymentEvent {
  eventId: string;
  type: PaymentEventType;
  orderId: string;
  /** VND */
  amount: number;
}

const EVENT_TYPES: ReadonlySet<string> = new Set(
  Object.values(PaymentEventType),
);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Parses and validates a message value; returns null for anything that can
 * never be applied, so the consumer skips it instead of retrying forever.
 */
export function parsePaymentEvent(raw: string): PaymentEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (
    !isRecord(value) ||
    typeof value.eventId !== 'string' ||
    !UUID.test(value.eventId) ||
    typeof value.type !== 'string' ||
    !EVENT_TYPES.has(value.type) ||
    // Orders are Mongo ObjectIds; anything else could never be applied and
    // would block the partition with endless retries.
    typeof value.orderId !== 'string' ||
    !isValidObjectId(value.orderId) ||
    typeof value.amount !== 'number' ||
    !Number.isSafeInteger(value.amount)
  ) {
    return null;
  }
  return {
    eventId: value.eventId,
    type: value.type as PaymentEventType,
    orderId: value.orderId,
    amount: value.amount,
  };
}
