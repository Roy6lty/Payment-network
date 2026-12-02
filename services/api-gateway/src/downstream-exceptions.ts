import { HttpException, HttpStatus } from '@nestjs/common';

export class RetryAfterException extends HttpException {
  constructor(
    message: string,
    status: HttpStatus,
    readonly retryAfterSeconds: number,
  ) {
    super(message, status);
  }
}

export class CircuitOpenException extends RetryAfterException {
  constructor(retryAfterSeconds: number) {
    super(
      'Payment service is temporarily unavailable',
      HttpStatus.SERVICE_UNAVAILABLE,
      retryAfterSeconds,
    );
  }
}

export class DownstreamTimeoutException extends RetryAfterException {
  constructor(retryAfterSeconds = 1) {
    super(
      'Payment service timed out',
      HttpStatus.GATEWAY_TIMEOUT,
      retryAfterSeconds,
    );
  }
}

export class DownstreamUnavailableException extends RetryAfterException {
  constructor(retryAfterSeconds = 1) {
    super(
      'Payment service is unavailable',
      HttpStatus.SERVICE_UNAVAILABLE,
      retryAfterSeconds,
    );
  }
}
