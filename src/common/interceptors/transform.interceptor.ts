import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable, map } from 'rxjs';
import { PaginationMeta } from '../utils/pagination';

export interface ApiResponse<T> {
  success: true;
  statusCode: number;
  message: string;
  meta?: PaginationMeta;
  data: T;
}

/** Payload a service may return to override the default message / attach meta. */
export interface ResponseEnvelope<T> {
  message?: string;
  meta?: PaginationMeta;
  data: T;
}

const isEnvelope = <T>(value: unknown): value is ResponseEnvelope<T> =>
  typeof value === 'object' &&
  value !== null &&
  'data' in value &&
  ('message' in value || 'meta' in value);

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponse<T>> {
    const statusCode = context
      .switchToHttp()
      .getResponse<Response>().statusCode;

    return next.handle().pipe(
      map((payload): ApiResponse<T> => {
        if (isEnvelope<T>(payload)) {
          return {
            success: true,
            statusCode,
            message: payload.message ?? 'Request successful',
            ...(payload.meta ? { meta: payload.meta } : {}),
            data: payload.data,
          };
        }

        return {
          success: true,
          statusCode,
          message: 'Request successful',
          data: payload,
        };
      }),
    );
  }
}
