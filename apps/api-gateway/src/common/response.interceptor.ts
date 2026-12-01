import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface StandardResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

function isStandardResponse<T>(data: unknown): data is StandardResponse<T> {
  return typeof data === 'object' && data !== null && 'success' in data;
}

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  StandardResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<StandardResponse<T>> {
    return next.handle().pipe(
      map((data): StandardResponse<T> => {
        // Nếu response đã có format chuẩn rồi thì giữ nguyên
        if (isStandardResponse<T>(data)) {
          return data;
        }

        // Format response thành công
        return {
          success: true,
          data: data,
        };
      }),
    );
  }
}
