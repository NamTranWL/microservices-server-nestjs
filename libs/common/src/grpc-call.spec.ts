import { status } from '@grpc/grpc-js';
import { NEVER, TimeoutError, of } from 'rxjs';

import { callGrpc, isDefiniteRejection } from './grpc-call';

describe('callGrpc', () => {
  it('returns the value', async () => {
    await expect(callGrpc(of(42))).resolves.toBe(42);
  });

  it('fails with a TimeoutError when the peer never answers', async () => {
    await expect(callGrpc(NEVER, 10)).rejects.toBeInstanceOf(TimeoutError);
  });
});

describe('isDefiniteRejection', () => {
  it.each([
    status.INVALID_ARGUMENT,
    status.FAILED_PRECONDITION,
    status.NOT_FOUND,
  ])('treats code %s as a definite rejection', (code) => {
    expect(isDefiniteRejection({ code, details: 'x' })).toBe(true);
  });

  it.each([status.UNAVAILABLE, status.DEADLINE_EXCEEDED, status.INTERNAL])(
    'treats code %s as unknown outcome',
    (code) => {
      expect(isDefiniteRejection({ code, details: 'x' })).toBe(false);
    },
  );

  it('treats a timeout as unknown outcome', () => {
    expect(isDefiniteRejection(new TimeoutError())).toBe(false);
  });
});
