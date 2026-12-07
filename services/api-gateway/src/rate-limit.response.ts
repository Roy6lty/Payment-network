import type { Response } from 'express';
import { RateLimitExceededException } from './rate-limit.exception.js';
import type { RateLimitDecision } from './rate-limit.types.js';

export function setRateLimitHeaders(
  response: Response,
  decision: RateLimitDecision,
): void {
  response.setHeader('RateLimit-Limit', String(decision.limit));
  response.setHeader('RateLimit-Remaining', String(decision.remaining));
  response.setHeader(
    'RateLimit-Reset',
    String(Math.ceil(decision.resetMs / 1000)),
  );
}

export function sendRateLimitExceeded(
  response: Response,
  exception: RateLimitExceededException,
): void {
  const status = exception.getStatus();
  const body = exception.getResponse();

  setRateLimitHeaders(response, exception.decision);
  response.setHeader('Retry-After', String(exception.retryAfterSeconds));
  response
    .status(status)
    .json(
      typeof body === 'string'
        ? { statusCode: status, message: body }
        : body,
    );
}
