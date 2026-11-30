export interface CreatePaymentIntentRequest {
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
export type PaymentIntentStatus = 'CREATED' | 'PENDING_BANK' | 'APPROVED' | 'DECLINED' | 'UNKNOWN';
export type PaymentAttemptStatus = Exclude<PaymentIntentStatus, 'CREATED'>;
export type AuthorizationCallbackStatus = 'AUTHORIZED' | 'DECLINED';
export interface AuthorizationCallbackRequest {
    paymentId?: string;
    sessionId: string;
    status: AuthorizationCallbackStatus;
    authorizationReference: string;
    declineCode?: string;
    bankTimestamp?: string;
}
export interface PaymentIntent {
    paymentId: string;
    status: PaymentIntentStatus;
    amount: number;
    currency: string;
    merchantOrderId: string;
    expiresAt: string;
    idempotencyKey: string;
    bankCategory: string;
    authorizationSessionId?: string;
    authorizationStatus?: AuthorizationCallbackStatus;
    authorizationDeclineCode?: string;
    attemptId?: string;
    authorizationReference?: string;
    transactionId?: string;
    bankReference?: string;
    declineCode?: string;
    bankTimestamp?: string;
}
export interface PaymentAttempt {
    attemptId: string;
    paymentId: string;
    status: PaymentAttemptStatus;
    authorizationReference: string;
    createdAt: string;
    transactionId?: string;
    bankReference?: string;
    declineCode?: string;
    bankTimestamp?: string;
}
