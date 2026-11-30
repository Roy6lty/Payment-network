import { Injectable } from '@nestjs/common';
import { DEFAULT_BANK_CATEGORY } from './bank-adapter.types.js';
import type { BankAdapter } from './bank-adapter.types.js';
import type {
  AuthorizePaymentRequest,
  AuthorizationSession,
  CreateAuthorizationSessionRequest,
  PaymentAuthorizationResult,
} from './authorization-session.types.js';

interface RawAuthorizationResult {
  status: 'APPROVED' | 'DECLINED';
  transaction_id?: string;
  bank_reference?: string;
  reason_code?: string;
  amount: number;
  currency: string;
  bank_timestamp: string;
}

@Injectable()
export class SandboxBankAdapter implements BankAdapter {
  readonly category = DEFAULT_BANK_CATEGORY;

  async createAuthorizationSession(
    input: CreateAuthorizationSessionRequest,
  ): Promise<AuthorizationSession> {
    return this.request<AuthorizationSession>('authorization-sessions', 'POST', input);
  }

  async authorizePayment(
    input: AuthorizePaymentRequest,
  ): Promise<PaymentAuthorizationResult> {
    try {
      const result = await this.request<RawAuthorizationResult>(
        'authorize-payment',
        'POST',
        input,
      );

      return {
        outcome: result.status,
        transactionId: result.transaction_id,
        bankReference: result.bank_reference,
        declineCode: result.reason_code,
        amount: result.amount,
        currency: result.currency,
        bankTimestamp: result.bank_timestamp,
      };
    } catch {
      return {
        outcome: 'UNKNOWN',
        amount: input.amount,
        currency: input.currency,
      };
    }
  }

  async getAuthorizationSession(sessionId: string): Promise<AuthorizationSession> {
    return this.request<AuthorizationSession>(
      `sandbox/authorization-sessions/${encodeURIComponent(sessionId)}`,
      'GET',
    );
  }

  async approveAuthorizationSession(
    sessionId: string,
  ): Promise<AuthorizationSession> {
    return this.request<AuthorizationSession>(
      `sandbox/authorization-sessions/${encodeURIComponent(sessionId)}/approve`,
      'POST',
    );
  }

  async declineAuthorizationSession(
    sessionId: string,
  ): Promise<AuthorizationSession> {
    return this.request<AuthorizationSession>(
      `sandbox/authorization-sessions/${encodeURIComponent(sessionId)}/decline`,
      'POST',
    );
  }

  private async request<T>(
    path: string,
    method: 'GET' | 'POST',
    input?: object,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Number(process.env.BANK_ADAPTER_TIMEOUT_MS ?? 2000),
    );

    try {
      const options: RequestInit = {
        method,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        signal: controller.signal,
      };
      if (input) {
        options.body = JSON.stringify(input);
      }

      const response = await fetch(
        `${process.env.SANDBOX_BANK_URL ?? 'http://localhost:3005'}/${path}`,
        options,
      );
      const body = (await response.json().catch(() => undefined)) as T | undefined;

      if (!response.ok || body === undefined) {
        throw new Error('Sandbox bank rejected the request');
      }

      return body;
    } finally {
      clearTimeout(timeout);
    }
  }
}
