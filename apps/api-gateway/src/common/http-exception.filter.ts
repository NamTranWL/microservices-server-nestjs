import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { httpExceptionMessage } from '@app/common';

export interface ErrorResponse {
  success: false;
  message: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      message = httpExceptionMessage(exception);
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    // Format error response theo chuẩn
    const errorResponse: ErrorResponse = {
      success: false,
      message: message,
    };

    response.status(status).json(errorResponse);
  }
}
