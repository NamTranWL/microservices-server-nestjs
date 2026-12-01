import { Metadata, status as GrpcStatus } from '@grpc/grpc-js';
import { extractGrpcCode, extractGrpcMessage } from './grpc-error.util';

describe('extractGrpcCode', () => {
  it('reads a top-level code', () => {
    expect(extractGrpcCode({ code: GrpcStatus.NOT_FOUND })).toBe(
      GrpcStatus.NOT_FOUND,
    );
  });

  it('falls back to status', () => {
    expect(extractGrpcCode({ status: GrpcStatus.UNAUTHENTICATED })).toBe(
      GrpcStatus.UNAUTHENTICATED,
    );
  });

  it('reads grpc-status from metadata', () => {
    const metadata = new Metadata();
    metadata.set('grpc-status', String(GrpcStatus.ALREADY_EXISTS));

    expect(extractGrpcCode({ metadata })).toBe(GrpcStatus.ALREADY_EXISTS);
  });

  it('finds a code nested inside a wrapper', () => {
    const wrapped = { error: { inner: { code: GrpcStatus.INVALID_ARGUMENT } } };

    expect(extractGrpcCode(wrapped)).toBe(GrpcStatus.INVALID_ARGUMENT);
  });

  it('returns undefined for non-objects and circular objects without a code', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(extractGrpcCode('boom')).toBeUndefined();
    expect(extractGrpcCode(null)).toBeUndefined();
    expect(extractGrpcCode(circular)).toBeUndefined();
  });
});

describe('extractGrpcMessage', () => {
  it('prefers details over message', () => {
    expect(
      extractGrpcMessage({ details: 'Email exists', message: '6 ...' }),
    ).toBe('Email exists');
  });

  it('uses message when details is missing', () => {
    expect(extractGrpcMessage(new Error('db down'))).toBe('db down');
  });

  it('finds a nested message', () => {
    expect(extractGrpcMessage({ error: { details: 'nested' } })).toBe('nested');
  });

  it('returns undefined when nothing is found', () => {
    expect(extractGrpcMessage({ code: 5 })).toBeUndefined();
    expect(extractGrpcMessage(undefined)).toBeUndefined();
  });
});
