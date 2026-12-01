import { BadRequestException } from '@nestjs/common';

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

// Visible ASCII only, like Stripe; a UUID v4 is the recommended value.
const KEY_PATTERN = /^[\x21-\x7E]{1,255}$/;

export function parseIdempotencyKey(raw: string | undefined): string {
  const key = raw?.trim();
  if (!key) {
    throw new BadRequestException(
      'Idempotency-Key header is required to create an order',
    );
  }
  if (!KEY_PATTERN.test(key)) {
    throw new BadRequestException(
      'Idempotency-Key must be 1-255 visible ASCII characters',
    );
  }
  return key;
}
