/**
 * Helpers for reading gRPC errors whose shape is not known at compile time.
 *
 * Errors reaching the gateway come from @grpc/grpc-js (`ServiceError`), from
 * Nest's RpcException wrapping, or from rxjs wrapping either of those, so the
 * status code and message can sit at different depths.
 */

const MAX_DEPTH = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function grpcStatusFromMetadata(metadata: unknown): number | undefined {
  if (!isRecord(metadata) || !(metadata.internalRepr instanceof Map)) {
    return undefined;
  }
  const values: unknown = metadata.internalRepr.get('grpc-status');
  if (Array.isArray(values) && values.length > 0) {
    const code = Number(values[0]);
    return Number.isNaN(code) ? undefined : code;
  }
  return undefined;
}

/** Returns the gRPC status code found in `error`, searching nested objects. */
export function extractGrpcCode(error: unknown, depth = 0): number | undefined {
  if (!isRecord(error) || depth > MAX_DEPTH) return undefined;
  if (typeof error.code === 'number') return error.code;
  if (typeof error.status === 'number') return error.status;

  const fromMetadata = grpcStatusFromMetadata(error.metadata);
  if (fromMetadata !== undefined) return fromMetadata;

  for (const value of Object.values(error)) {
    const code = extractGrpcCode(value, depth + 1);
    if (code !== undefined) return code;
  }
  return undefined;
}

/** Returns the most specific message found in `error`, searching nested objects. */
export function extractGrpcMessage(
  error: unknown,
  depth = 0,
): string | undefined {
  if (!isRecord(error) || depth > MAX_DEPTH) return undefined;
  if (typeof error.details === 'string') return error.details;
  if (typeof error.message === 'string') return error.message;

  for (const value of Object.values(error)) {
    const message = extractGrpcMessage(value, depth + 1);
    if (message !== undefined) return message;
  }
  return undefined;
}
