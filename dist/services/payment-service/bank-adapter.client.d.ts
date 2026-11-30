import type { AuthorizationSession, CreateAuthorizationSessionRequest } from './authorization-session.types.js';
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
export declare class BankAdapterClient {
    createAuthorizationSession(input: CreateAuthorizationSessionRequest, context: RequestContextHeaders): Promise<AuthorizationSession>;
    authorizePayment(input: AuthorizePaymentRequest, context: RequestContextHeaders): Promise<BankAuthorizationResult>;
    private post;
}
