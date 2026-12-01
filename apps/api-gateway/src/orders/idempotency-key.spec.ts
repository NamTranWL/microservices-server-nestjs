import { BadRequestException } from '@nestjs/common';
import { parseIdempotencyKey } from './idempotency-key';

describe('parseIdempotencyKey', () => {
  it('accepts a UUID and trims whitespace', () => {
    const key = '3f1c8a52-6a4e-4b8e-9a39-0f6f2b7a1d10';

    expect(parseIdempotencyKey(`  ${key} `)).toBe(key);
  });

  it.each([undefined, '', '   '])('rejects a missing key (%p)', (raw) => {
    expect(() => parseIdempotencyKey(raw)).toThrow(BadRequestException);
  });

  it.each([
    ['too long', 'a'.repeat(256)],
    ['inner space', 'abc def'],
    ['non-ASCII', 'đơn-hàng-1'],
  ])('rejects a key with %s', (_label, raw) => {
    expect(() => parseIdempotencyKey(raw)).toThrow(BadRequestException);
  });

  it('accepts the maximum length', () => {
    expect(parseIdempotencyKey('a'.repeat(255))).toHaveLength(255);
  });
});
