import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';

/**
 * Shared gRPC exception filter to convert Nest HttpException (and other errors)
 * into gRPC-friendly RpcException instances with appropriate status codes.
 *
 * Use in microservice bootstrap:
 *
 *   app.useGlobalFilters(new GrpcExceptionsFilter());
 */
@Catch()
export class GrpcExceptionsFilter implements ExceptionFilter {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  catch(exception: unknown, _host: ArgumentsHost) {
    if (exception instanceof RpcException) {
      // Already a gRPC exception → rethrow as-is
      throw exception;
    }

    let code = GrpcStatus.UNKNOWN;
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();

      if (typeof response === 'string') {
        message = response;
      } else if (response && typeof response === 'object') {
        // Prefer explicit message field if present, otherwise HttpException.message
        message = (response as any).message || exception.message;
      }

      switch (status) {
        case 400:
          code = GrpcStatus.INVALID_ARGUMENT;
          break;
        case 401:
          code = GrpcStatus.UNAUTHENTICATED;
          break;
        case 404:
          code = GrpcStatus.NOT_FOUND;
          break;
        case 409:
          code = GrpcStatus.ALREADY_EXISTS;
          break;
        case 410:
          code = GrpcStatus.FAILED_PRECONDITION;
          break;
        default:
          code = GrpcStatus.UNKNOWN;
      }

      throw new RpcException({ code, message });
    }

    if (exception instanceof Error) {
      message = exception.message;
    }

    throw new RpcException({ code: GrpcStatus.UNKNOWN, message });
  }
}


