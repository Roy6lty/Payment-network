import {
  BadGatewayException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import {
  DownstreamTimeoutException,
  DownstreamUnavailableException,
} from './downstream-exceptions.js';
import type { RequestContext } from './request-context.types.js';

interface CreatePaymentIntentRequest {
  amount: number;
  currency: string;
  merchantOrderId: string;
  expiresAt: string;
  idempotencyKey: string;
  bankCategory?: string;
}

export interface ConfirmPaymentIntentRequest {
  authorizationReference: string;
}

export interface AuthorizationSession {
  sessionId: string;
  paymentId: string;
  status: 'PENDING' | 'AUTHORIZED' | 'DECLINED';
  amount: number;
  currency: string;
  merchantOrderId: string;
  authorizationUrl: string;
  expiresAt: string;
  authorizationReference?: string;
  declineCode?: string;
}

export interface PaymentIntent {
  paymentId: string;
  status: 'CREATED' | 'PENDING_BANK' | 'APPROVED' | 'DECLINED' | 'UNKNOWN';
  amount: number;
  currency: string;
  merchantOrderId: string;
  expiresAt: string;
  idempotencyKey: string;
  authorizationSessionId?: string;
  attemptId?: string;
  authorizationReference?: string;
  transactionId?: string;
  bankReference?: string;
  declineCode?: string;
  bankTimestamp?: string;
}

@Injectable()
export class PaymentServiceClient {
  private readonly downstreamService = 'payment-service';

  constructor(private readonly circuitBreaker: CircuitBreakerRegistry) {}

  async createPaymentIntent(
    input: CreatePaymentIntentRequest,
    context: RequestContext,
  ): Promise<PaymentIntent> {
    return this.post<PaymentIntent>('payment-intents', input, context);
  }

  async confirmPaymentIntent(
    paymentId: string,
    input: ConfirmPaymentIntentRequest,
    context: RequestContext,
  ): Promise<PaymentIntent> {
    return this.post<PaymentIntent>(
      `payment-intents/${encodeURIComponent(paymentId)}/confirm`,
      input,
      context,
    );
  }

  async createAuthorizationSession(
    paymentId: string,
    context: RequestContext,
  ): Promise<AuthorizationSession> {
    return this.post<AuthorizationSession>(
      `payment-intents/${encodeURIComponent(paymentId)}/authorization-session`,
      {},
      context,
    );
  }

  private async post<T>(
    path: string,
    input: object,
    context: RequestContext,
  ): Promise<T> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'content-type': 'application/json',
      'x-request-id': context.requestId,
      'x-correlation-id': context.correlationId,
    };

    if (context.participant) {
      headers['x-participant-id'] = context.participant.clientId;
      headers['x-participant-key-id'] = context.participant.keyId;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs());
    let result: {
      response: globalThis.Response;
      body: T | { message?: string | string[] } | undefined;
    };

    try {
      result = await this.circuitBreaker.execute(
        this.downstreamService,
        async () => {
          try {
            const response = await fetch(
              `${process.env.PAYMENT_SERVICE_URL ?? 'http://localhost:3003'}/${path}`,
              {
                method: 'POST',
                headers,
                body: JSON.stringify(input),
                signal: controller.signal,
              },
            );
            const body = (await response.json().catch(() => undefined)) as
              | T
              | { message?: string | string[] }
              | undefined;

            if (
              !response.ok &&
              response.status >= 500
            ) {
              throw new BadGatewayException(
                body ?? 'Payment service request failed',
              );
            }

            return { response, body };
          } catch (error) {
            if (controller.signal.aborted) {
              throw new DownstreamTimeoutException();
            }

            if (error instanceof HttpException) {
              throw error;
            }

            throw new DownstreamUnavailableException();
          }
        },
        (error) =>
          !(error instanceof HttpException) || error.getStatus() >= 500,
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!result.response.ok) {
      throw new HttpException(
        result.body ?? 'Payment service request failed',
        result.response.status,
      );
    }

    return result.body as T;
  }

  private timeoutMs(): number {
    const parsed = Number(process.env.PAYMENT_SERVICE_TIMEOUT_MS ?? 2000);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : 2000;
  }
}
