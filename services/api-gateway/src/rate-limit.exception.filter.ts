import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { getTelemetryLogger } from '@app/telemetry';
import { RateLimitExceededException } from './rate-limit.exception.js';
import { sendRateLimitExceeded } from './rate-limit.response.js';

@Catch(RateLimitExceededException)
export class RateLimitExceptionFilter implements ExceptionFilter {
  catch(exception: RateLimitExceededException, host: ArgumentsHost): void {
    getTelemetryLogger().emitEvent(
      'rate_limit.exceeded',
      {
        'rate_limit.limit': exception.decision.limit,
        'rate_limit.remaining': exception.decision.remaining,
        'http.response.status_code': 429,
      },
      'warn',
    );

    sendRateLimitExceeded(
      host.switchToHttp().getResponse<Response>(),
      exception,
    );
  }
}
