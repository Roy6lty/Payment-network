import type {
  AuthorizePaymentRequest,
  AuthorizationSession,
  CreateAuthorizationSessionRequest,
  PaymentAuthorizationResult,
} from './authorization-session.types.js';

export const DEFAULT_BANK_CATEGORY = 'SANDBOX';
export type BankCategory = string;

export interface BankAdapter {
  readonly category: BankCategory;
  createAuthorizationSession(
    input: CreateAuthorizationSessionRequest,
  ): Promise<AuthorizationSession>;
  authorizePayment(
    input: AuthorizePaymentRequest,
  ): Promise<PaymentAuthorizationResult>;
}
