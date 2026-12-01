/**
 * proto-loader options shared by every gRPC client and server.
 *
 * Money is `int64` (VND). Without `longs: Number`, proto-loader decodes int64
 * as Long objects, which break arithmetic and JSON responses. VND amounts stay
 * far below Number.MAX_SAFE_INTEGER, so converting to number is lossless.
 */
export const GRPC_LOADER_OPTIONS = { longs: Number };
