/**
 * Money is an integer number of VND (no minor unit). Keep every amount an
 * integer so it maps to int64 on the wire and to VNPay's integer amount.
 */

/** Price after a percentage discount, rounded half-up to whole VND. */
export function applyDiscount(price: number, discountPercent: number): number {
  if (!Number.isSafeInteger(price) || price < 0) {
    throw new RangeError(`price must be a non-negative integer, got ${price}`);
  }
  if (!(discountPercent >= 0 && discountPercent <= 100)) {
    throw new RangeError(
      `discount must be between 0 and 100, got ${discountPercent}`,
    );
  }
  // Work in hundredths of a percent to avoid float drift, e.g. 15.5%.
  const basisPoints = Math.round(discountPercent * 100);
  return Math.round((price * (10_000 - basisPoints)) / 10_000);
}

export function isVndAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
