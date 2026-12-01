import { join } from 'path';
import { loadSync } from '@grpc/proto-loader';

import { GRPC_LOADER_OPTIONS } from './grpc-loader';

type ResponseCodec = {
  responseSerialize: (value: object) => Buffer;
  responseDeserialize: (bytes: Buffer) => Record<string, unknown>;
};

/** Encode/decode functions for a method's response, as gRPC would use them. */
function responseCodec(
  protoFile: string,
  service: string,
  method: string,
): ResponseCodec {
  const definition = loadSync(join(process.cwd(), 'proto', protoFile), {
    ...GRPC_LOADER_OPTIONS,
  });
  const methods = definition[service] as unknown as Record<
    string,
    ResponseCodec
  >;
  return methods[method];
}

function roundTrip(codec: ResponseCodec, value: object) {
  return codec.responseDeserialize(codec.responseSerialize(value));
}

describe('GRPC_LOADER_OPTIONS', () => {
  it('decodes int64 order amounts as plain numbers', () => {
    const codec = responseCodec(
      'orders.proto',
      'orders.OrdersService',
      'CreateOrder',
    );
    const amount = 1_234_567_890_123; // beyond int32, still a safe integer

    const decoded = roundTrip(codec, {
      totalAmount: amount,
      items: [{ originalPrice: 150_000, price: 127_500, discount: 15 }],
    }) as {
      totalAmount: unknown;
      items: { originalPrice: unknown; price: unknown }[];
    };

    expect(decoded.totalAmount).toBe(amount);
    expect(decoded.items[0].originalPrice).toBe(150_000);
    expect(decoded.items[0].price).toBe(127_500);
  });

  it('decodes int64 product prices as plain numbers', () => {
    const codec = responseCodec(
      'products.proto',
      'products.ProductsService',
      'GetProduct',
    );

    expect(roundTrip(codec, { price: 99_000 }).price).toBe(99_000);
  });
});
