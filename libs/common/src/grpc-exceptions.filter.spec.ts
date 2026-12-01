import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { firstValueFrom } from 'rxjs';
import { GrpcExceptionsFilter } from './grpc-exceptions.filter';

type RpcError = { code: number; message: string };

describe('GrpcExceptionsFilter', () => {
  const filter = new GrpcExceptionsFilter();
  const host = {} as ArgumentsHost;

  async function catchAsRpc(exception: unknown): Promise<RpcException> {
    const result$ = filter.catch(exception, host);
    try {
      await firstValueFrom(result$);
    } catch (err) {
      return err as RpcException;
    }
    throw new Error('filter did not return an erroring observable');
  }

  it.each([
    [new BadRequestException('bad'), GrpcStatus.INVALID_ARGUMENT],
    [new UnauthorizedException('no'), GrpcStatus.UNAUTHENTICATED],
    [new NotFoundException('missing'), GrpcStatus.NOT_FOUND],
    [new ConflictException('dup'), GrpcStatus.ALREADY_EXISTS],
    [new HttpException('gone', 410), GrpcStatus.FAILED_PRECONDITION],
    [new InternalServerErrorException('boom'), GrpcStatus.UNKNOWN],
  ])('maps %p to gRPC code %i', async (exception, expectedCode) => {
    const rpc = await catchAsRpc(exception);

    expect(rpc).toBeInstanceOf(RpcException);
    expect((rpc.getError() as RpcError).code).toBe(expectedCode);
  });

  it('keeps the HTTP exception message', async () => {
    const rpc = await catchAsRpc(new NotFoundException('Product not found'));

    expect((rpc.getError() as RpcError).message).toBe('Product not found');
  });

  it('passes an existing RpcException through unchanged', async () => {
    const original = new RpcException({
      code: GrpcStatus.RESOURCE_EXHAUSTED,
      message: 'out of stock',
    });

    await expect(catchAsRpc(original)).resolves.toBe(original);
  });

  it('wraps unknown errors as UNKNOWN with their message', async () => {
    const rpc = await catchAsRpc(new Error('db down'));

    expect(rpc.getError()).toEqual({
      code: GrpcStatus.UNKNOWN,
      message: 'db down',
    });
  });
});
