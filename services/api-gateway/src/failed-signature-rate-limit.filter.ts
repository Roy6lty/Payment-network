import {
  Catch,
  ServiceUnavailableException,
  type ArgumentsHost,
  type ExceptionFilter,
  type HttpException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getTelemetryLogger } from '@app/telemetry';
import { RateLimitExceededException } from './rate-limit.exception.js';
import { sendRateLimitExceeded } from './rate-limit.response.js';
import { RateLimitService } from './rate-limit.service.js';
import type { RateLimitDecision } from './rate-limit.types.js';
import { SignatureVerificationException } from './signature-verification.exception.js';

@Catch(SignatureVerificationException)
export class FailedSignatureRateLimitFilter implements ExceptionFilter {
  constructor(private readonly rateLimiter: RateLimitService) {}

  async catch(
    exception: SignatureVerificationException,
    host: ArgumentsHost,
  ): Promise<void> {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const logger = getTelemetryLogger();
    let decision: RateLimitDecision;

    logger.emitEvent(
      'security.signature.rejected',
      {
        'error.kind': 'signature_invalid',
        reason: exception.message,
      },
      'warn',
    );

    try {
      decision = await this.rateLimiter.consumeFailedAttempt(
        request.ip || 'unknown',
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        sendHttpException(response, error);
        return;
      }

      throw error;
    }

    if (!decision.allowed) {
      logger.emitEvent(
        'rate_limit.exceeded',
        {
          'rate_limit.policy': 'failed-signature',
          'http.response.status_code': 429,
        },
        'warn',
      );
      sendRateLimitExceeded(
        response,
        new RateLimitExceededException(decision),
      );
      return;
    }

    sendHttpException(response, exception);
  }
}

function sendHttpException(
  response: Response,
  exception: HttpException,
): void {
  const status = exception.getStatus();
  const body = exception.getResponse();

  response
    .status(status)
    .json(
      typeof body === 'string'
        ? { statusCode: status, message: body }
        : body,
    );
}
