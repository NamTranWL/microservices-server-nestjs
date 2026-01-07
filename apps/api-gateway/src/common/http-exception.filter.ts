import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';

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
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        exceptionResponse &&
        typeof exceptionResponse === 'object'
      ) {
        // Lấy message từ exception response
        const responseObj = exceptionResponse as any;
        message =
          (Array.isArray(responseObj.message)
            ? responseObj.message.join(', ')
            : exception.message);
      }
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

