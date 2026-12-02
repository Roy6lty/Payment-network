import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { RetryAfterException } from './downstream-exceptions.js';

@Catch(RetryAfterException)
export class RetryAfterExceptionFilter implements ExceptionFilter {
  catch(exception: RetryAfterException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception.getStatus();
    const body = exception.getResponse();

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
