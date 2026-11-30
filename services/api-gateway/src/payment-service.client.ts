import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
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
    let response: globalThis.Response;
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

    try {
      response = await fetch(
        `${process.env.PAYMENT_SERVICE_URL ?? 'http://localhost:3003'}/${path}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(input),
        },
      );
    } catch {
      throw new BadGatewayException('Payment service is unavailable');
    }

    const body = (await response.json().catch(() => undefined)) as
      | T
      | { message?: string | string[] }
      | undefined;

    if (!response.ok) {
      const status =
        response.status >= HttpStatus.BAD_REQUEST &&
        response.status < HttpStatus.INTERNAL_SERVER_ERROR
          ? response.status
          : HttpStatus.BAD_GATEWAY;

      throw new HttpException(
        body ?? 'Payment service request failed',
        status,
      );
    }

    return body as T;
  }
}
