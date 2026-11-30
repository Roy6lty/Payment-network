import { Injectable } from '@nestjs/common';
import { BankAdapterRegistry } from './bank-adapter.registry.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';
import type {
  AuthorizePaymentRequest,
  AuthorizationSession,
  CreateAuthorizationSessionRequest,
  PaymentAuthorizationResult,
} from './authorization-session.types.js';

@Injectable()
export class AuthorizationSessionService {
  constructor(
    private readonly bankAdapterRegistry: BankAdapterRegistry,
    private readonly sandboxBankAdapter: SandboxBankAdapter,
  ) {}

  create(input: CreateAuthorizationSessionRequest): Promise<AuthorizationSession> {
    return this.bankAdapterRegistry
      .get(input.bankCategory)
      .createAuthorizationSession(input);
  }

  approve(sessionId: string): Promise<AuthorizationSession> {
    return this.sandboxBankAdapter.approveAuthorizationSession(sessionId);
  }

  decline(sessionId: string): Promise<AuthorizationSession> {
    return this.sandboxBankAdapter.declineAuthorizationSession(sessionId);
  }

  authorizePayment(
    input: AuthorizePaymentRequest,
  ): Promise<PaymentAuthorizationResult> {
    return this.bankAdapterRegistry
      .get(input.bankCategory)
      .authorizePayment(input);
  }

  get(sessionId: string): Promise<AuthorizationSession> {
    return this.sandboxBankAdapter.getAuthorizationSession(sessionId);
  }
}
