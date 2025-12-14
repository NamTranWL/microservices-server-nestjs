import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { Observable, throwError } from 'rxjs';

@Catch()
export class GrpcExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): Observable<never> {
    // If it's already an RpcException, return as Observable error
    if (exception instanceof RpcException) {
      return throwError(() => exception);
    }

    let code = GrpcStatus.UNKNOWN;
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') {
        message = response;
      } else if (response && typeof response === 'object') {
        // @ts-ignore
        message = (response as any).message || exception.message;
      }

      switch (status) {
        case 400:
          code = GrpcStatus.INVALID_ARGUMENT;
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

      return throwError(() => new RpcException({ code, message }));
    }

    if (exception instanceof Error) {
      message = exception.message;
    }

    return throwError(() => new RpcException({ code: GrpcStatus.UNKNOWN, message }));
  }
}

