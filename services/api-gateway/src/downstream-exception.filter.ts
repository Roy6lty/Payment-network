import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { getTelemetryLogger } from '@app/telemetry';
import {
  CircuitOpenException,
  DownstreamTimeoutException,
  RetryAfterException,
} from './downstream-exceptions.js';

@Catch(RetryAfterException)
export class RetryAfterExceptionFilter implements ExceptionFilter {
  catch(exception: RetryAfterException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception.getStatus();
    const body = exception.getResponse();

    getTelemetryLogger().emitEvent(
      'downstream.request.failed',
      {
        'downstream.service': 'payment-service',
        'error.kind':
          exception instanceof CircuitOpenException
            ? 'circuit_open'
            : exception instanceof DownstreamTimeoutException
              ? 'downstream_timeout'
              : 'downstream_unavailable',
        'http.response.status_code': status,
        'retry_after_seconds': exception.retryAfterSeconds,
      },
      'error',
    );

    response.setHeader('Retry-After', String(exception.retryAfterSeconds));
    response
      .status(status)
      .json(
        typeof body === 'string'
          ? { statusCode: status, message: body }
          : body,
      );
  }
}
