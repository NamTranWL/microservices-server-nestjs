import { createHash } from 'crypto';

import type { CreateOrderRequest } from '@app/common/types/order.pb';

export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

/**
 * Stable fingerprint of what the client asked for. Item order does not
 * matter, so [A, B] and [B, A] hash the same.
 */
export function hashCreateOrderRequest(data: CreateOrderRequest): string {
  const items = [...data.items]
    .map((i) => [i.productId, i.quantity] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const canonical = JSON.stringify({
    items,
    paymentMethod: data.paymentMethod ?? null,
  });
  return createHash('sha256').update(canonical).digest('hex');
}
