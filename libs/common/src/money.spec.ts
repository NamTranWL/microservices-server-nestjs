import { applyDiscount, isVndAmount } from './money';

describe('applyDiscount', () => {
  it.each([
    [100_000, 0, 100_000],
    [100_000, 100, 0],
    [150_000, 15, 127_500],
    [99_999, 10, 89_999], // 89_999.1 rounds down
    [99_995, 10, 89_996], // 89_995.5 rounds up
    [199_000, 15.5, 168_155], // 168_155 exactly
    [3, 33.33, 2],
  ])('price %i with %d%% off = %i', (price, discount, expected) => {
    const result = applyDiscount(price, discount);

    expect(result).toBe(expected);
    expect(Number.isInteger(result)).toBe(true);
  });

  it('rejects non-integer prices and out-of-range discounts', () => {
    expect(() => applyDiscount(10.5, 10)).toThrow(RangeError);
    expect(() => applyDiscount(-1, 10)).toThrow(RangeError);
    expect(() => applyDiscount(1000, 101)).toThrow(RangeError);
    expect(() => applyDiscount(1000, Number.NaN)).toThrow(RangeError);
  });
});

describe('isVndAmount', () => {
  it('accepts only non-negative safe integers', () => {
    expect(isVndAmount(0)).toBe(true);
    expect(isVndAmount(1_500_000)).toBe(true);
    expect(isVndAmount(1.5)).toBe(false);
    expect(isVndAmount(-1)).toBe(false);
    expect(isVndAmount('1000')).toBe(false);
  });
});
