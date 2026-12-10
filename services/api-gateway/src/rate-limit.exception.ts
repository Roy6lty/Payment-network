import { HttpException, HttpStatus } from '@nestjs/common';
import type { RateLimitDecision } from './rate-limit.types.js';

export class RateLimitExceededException extends HttpException {
  readonly retryAfterSeconds: number;

  constructor(readonly decision: RateLimitDecision) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(decision.retryAfterMs / 1000),
    );

    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        message: 'Rate limit exceeded',
        limit: decision.limit,
        remaining: decision.remaining,
        reset: Math.ceil(decision.resetMs / 1000),
        retryAfter: retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );

    this.retryAfterSeconds = retryAfterSeconds;
  }
}
