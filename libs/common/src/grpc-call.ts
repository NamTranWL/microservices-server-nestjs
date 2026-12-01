import { status } from '@grpc/grpc-js';
import { lastValueFrom, timeout, type Observable } from 'rxjs';

import { extractGrpcCode } from './grpc-error.util';

/** Default deadline for service-to-service calls. */
export const GRPC_CALL_TIMEOUT_MS = 5_000;

/**
 * Awaits a gRPC client call with a deadline. Nest's gRPC clients have no
 * deadline by default, so a hung peer would otherwise hang the caller.
 */
export function callGrpc<T>(
  call: Observable<T>,
  ms: number = GRPC_CALL_TIMEOUT_MS,
): Promise<T> {
  return lastValueFrom(call.pipe(timeout(ms)));
}

/**
 * True when the peer gave a definite "no" (the request itself was refused),
 * as opposed to a timeout or outage where the call may or may not have
 * taken effect.
 */
export function isDefiniteRejection(err: unknown): boolean {
  const code = extractGrpcCode(err);
  return (
    code === status.INVALID_ARGUMENT ||
    code === status.FAILED_PRECONDITION ||
    code === status.NOT_FOUND ||
    code === status.ALREADY_EXISTS ||
    code === status.PERMISSION_DENIED
  );
}
