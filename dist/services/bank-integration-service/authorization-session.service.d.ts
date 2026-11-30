import { BankAdapterRegistry } from './bank-adapter.registry.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';
import type { AuthorizePaymentRequest, AuthorizationSession, CreateAuthorizationSessionRequest, PaymentAuthorizationResult } from './authorization-session.types.js';
export declare class AuthorizationSessionService {
    private readonly bankAdapterRegistry;
    private readonly sandboxBankAdapter;
    constructor(bankAdapterRegistry: BankAdapterRegistry, sandboxBankAdapter: SandboxBankAdapter);
    create(input: CreateAuthorizationSessionRequest): Promise<AuthorizationSession>;
    approve(sessionId: string): Promise<AuthorizationSession>;
    decline(sessionId: string): Promise<AuthorizationSession>;
    authorizePayment(input: AuthorizePaymentRequest): Promise<PaymentAuthorizationResult>;
    get(sessionId: string): Promise<AuthorizationSession>;
}
