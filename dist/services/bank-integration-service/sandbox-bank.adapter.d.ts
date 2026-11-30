import type { BankAdapter } from './bank-adapter.types.js';
import type { AuthorizePaymentRequest, AuthorizationSession, CreateAuthorizationSessionRequest, PaymentAuthorizationResult } from './authorization-session.types.js';
export declare class SandboxBankAdapter implements BankAdapter {
    readonly category = "SANDBOX";
    createAuthorizationSession(input: CreateAuthorizationSessionRequest): Promise<AuthorizationSession>;
    authorizePayment(input: AuthorizePaymentRequest): Promise<PaymentAuthorizationResult>;
    getAuthorizationSession(sessionId: string): Promise<AuthorizationSession>;
    approveAuthorizationSession(sessionId: string): Promise<AuthorizationSession>;
    declineAuthorizationSession(sessionId: string): Promise<AuthorizationSession>;
    private request;
}
