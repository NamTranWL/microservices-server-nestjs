import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { status as GrpcStatus } from '@grpc/grpc-js';

export interface GrpcError {
  code?: number;
  details?: string;
  message?: string;
}

@Injectable()
export abstract class BaseGatewayService {
  protected readonly logger: Logger;

  constructor(serviceName: string) {
    this.logger = new Logger(serviceName);
  }

  /**
   * Convert gRPC error to HTTP exception
   * Mapping:
   * - NOT_FOUND (5) → 404 NotFoundException
   * - INVALID_ARGUMENT (3) → 400 BadRequestException
   * - PERMISSION_DENIED (7) → 403 ForbiddenException
   * - UNAUTHENTICATED (16) → 401 UnauthorizedException
   * - ALREADY_EXISTS (6) → 409 Conflict (BadRequestException)
   * - FAILED_PRECONDITION (9) → 409 Conflict (e.g. out of stock, invalid status change)
   * - ABORTED (10) → 409 Conflict (concurrent update, retry)
   * - UNAVAILABLE (14) → 503 Service Unavailable
   * - Others → 500 InternalServerErrorException
   */
  protected handleGrpcError(error: GrpcError): never {
    const code = error?.code;
    const message = this.extractErrorMessage(error);

    this.logger.error(`gRPC error: ${code} - ${message}`, {
      code,
      message,
      error,
    });

    switch (code) {
      case GrpcStatus.NOT_FOUND:
        throw new NotFoundException(message);

      case GrpcStatus.INVALID_ARGUMENT:
        throw new BadRequestException(message);

      case GrpcStatus.PERMISSION_DENIED:
        throw new ForbiddenException(message);

      case GrpcStatus.UNAUTHENTICATED:
        throw new UnauthorizedException(message);

      case GrpcStatus.ALREADY_EXISTS:
        throw new BadRequestException(message);

      case GrpcStatus.FAILED_PRECONDITION:
      case GrpcStatus.ABORTED:
        throw new ConflictException(message);

      case GrpcStatus.UNAVAILABLE:
        throw new InternalServerErrorException(message);

      case GrpcStatus.DEADLINE_EXCEEDED:
        throw new InternalServerErrorException(message);

      case GrpcStatus.RESOURCE_EXHAUSTED:
        throw new InternalServerErrorException(message);

      default:
        // Log unknown errors for debugging
        this.logger.error('Unhandled gRPC error', {
          code,
          message,
          error,
        });
        throw new InternalServerErrorException(message);
    }
  }

  /**
   * Extract error message from gRPC error object
   */
  private extractErrorMessage(error: GrpcError): string {
    if (error?.details) {
      return error.details;
    }
    if (error?.message) {
      return error.message;
    }
    if (typeof error === 'string') {
      return error;
    }
    return 'Unknown error occurred';
  }
}
