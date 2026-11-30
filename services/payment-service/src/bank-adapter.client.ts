import { BadGatewayException, Injectable } from '@nestjs/common';
import type {
  AuthorizationSession,
  CreateAuthorizationSessionRequest,
} from './authorization-session.types.js';

export interface AuthorizePaymentRequest {
  paymentId: string;
  attemptId: string;
  amount: number;
  currency: string;
  merchantOrderId: string;
  expiresAt: string;
  authorizationReference: string;
  bankCategory: string;
}

export type BankAuthorizationOutcome = 'APPROVED' | 'DECLINED' | 'UNKNOWN';

export interface BankAuthorizationResult {
  outcome: BankAuthorizationOutcome;
  transactionId?: string;
  bankReference?: string;
  declineCode?: string;
  amount?: number;
  currency?: string;
  bankTimestamp?: string;
}

export interface RequestContextHeaders {
  requestId?: string;
  correlationId?: string;
}

@Injectable()
export class BankAdapterClient {
  async createAuthorizationSession(
    input: CreateAuthorizationSessionRequest,
    context: RequestContextHeaders,
  ): Promise<AuthorizationSession> {
    try {
      const response = await this.post('authorization-sessions', input, context);
      return response as AuthorizationSession;
    } catch {
      throw new BadGatewayException(
        'Bank authorization service is unavailable',
      );
    }
  }

  async authorizePayment(
    input: AuthorizePaymentRequest,
    context: RequestContextHeaders,
  ): Promise<BankAuthorizationResult> {
    try {
      const result = (await this.post('authorize-payment', input, context)) as
        | BankAuthorizationResult
        | undefined;

      if (
        result &&
        ['APPROVED', 'DECLINED', 'UNKNOWN'].includes(result.outcome)
      ) {
        return result;
      }
    } catch {
      // A transport failure cannot tell us whether the bank debited the account.
    }

    return { outcome: 'UNKNOWN' };
  }

  private async post(
    path: string,
    input: object,
    context: RequestContextHeaders,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'content-type': 'application/json',
    };

    if (context.requestId) {
      headers['x-request-id'] = context.requestId;
    }

    if (context.correlationId) {
      headers['x-correlation-id'] = context.correlationId;
    }

    let response: globalThis.Response;
    try {
      response = await fetch(
        `${process.env.BANK_INTEGRATION_SERVICE_URL ?? 'http://localhost:3004'}/${path}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(input),
        },
      );
    } catch {
      throw new Error('Bank integration service is unavailable');
    }

    const body = await response.json().catch(() => undefined);
    if (!response.ok) {
      throw new Error('Bank integration service rejected the request');
    }

    return body;
  }
} 
