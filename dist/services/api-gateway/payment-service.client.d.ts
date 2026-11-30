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
export declare class PaymentServiceClient {
    createPaymentIntent(input: CreatePaymentIntentRequest, context: RequestContext): Promise<PaymentIntent>;
    confirmPaymentIntent(paymentId: string, input: ConfirmPaymentIntentRequest, context: RequestContext): Promise<PaymentIntent>;
    createAuthorizationSession(paymentId: string, context: RequestContext): Promise<AuthorizationSession>;
    private post;
}
export {};
