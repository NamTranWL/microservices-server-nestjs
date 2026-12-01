import type { HttpException } from '@nestjs/common';

/**
 * Human-readable message of an HttpException. Validation errors carry an
 * array of messages in the response body; those are joined with ", ".
 */
export function httpExceptionMessage(exception: HttpException): string {
  const response = exception.getResponse();
  if (typeof response === 'string') return response;

  const { message } = response as { message?: unknown };
  if (Array.isArray(message)) return message.map(String).join(', ');
  if (typeof message === 'string' && message.length > 0) return message;
  return exception.message;
}
