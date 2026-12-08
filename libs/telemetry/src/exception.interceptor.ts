import {
  HttpException,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { catchError, throwError, type Observable } from 'rxjs';
import { getTelemetryLogger } from './logger.js';

@Injectable()
export class TelemetryExceptionInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        logException(context, error);
        return throwError(() => error);
      }),
    );
  }
}

function logException(context: ExecutionContext, error: unknown): void {
  const request = context.switchToHttp().getRequest<Request>();
  const requestContext = request.requestContext;
  const status = error instanceof HttpException ? error.getStatus() : 500;
  const level = status >= 500 ? 'error' : 'warn';
  const message = error instanceof Error ? error.message : String(error);
  const path = request.originalUrl.split('?')[0] ?? request.path;

  getTelemetryLogger().emitEvent(
    'http.request.error',
    {
      'http.request.method': request.method,
      'url.path': path,
      'http.response.status_code': status,
      'error.kind':
        error instanceof HttpException
          ? status >= 500
            ? 'http_server_error'
            : 'http_client_error'
          : 'unhandled',
      'error.type': error instanceof Error ? error.name : 'Error',
      'error.message': message,
      ...(error instanceof Error && error.stack
        ? { 'error.stack': error.stack }
        : {}),
      request_id: requestContext?.requestId,
      correlation_id: requestContext?.correlationId,
      ...(requestContext?.traceId ? { trace_id: requestContext.traceId } : {}),
      ...(requestContext?.spanId ? { span_id: requestContext.spanId } : {}),
      ...(requestContext?.participant?.clientId
        ? { participant_id: requestContext.participant.clientId }
        : {}),
      ...(requestContext?.paymentId
        ? { payment_id: requestContext.paymentId }
        : {}),
    },
    level,
  );
}
