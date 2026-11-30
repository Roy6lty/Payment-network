export interface CreateAuthorizationSessionRequest {
    paymentId: string;
    amount: number;
    currency: string;
    merchantOrderId: string;
    expiresAt: string;
    bankCategory?: string;
}
export type AuthorizationSessionStatus = 'PENDING' | 'AUTHORIZED' | 'DECLINED';
export interface AuthorizationSession {
    sessionId: string;
    paymentId: string;
    status: AuthorizationSessionStatus;
    amount: number;
    currency: string;
    merchantOrderId: string;
    authorizationUrl: string;
    expiresAt: string;
    authorizationReference?: string;
    declineCode?: string;
}
export interface AuthorizePaymentRequest {
    paymentId: string;
    attemptId: string;
    amount: number;
    currency: string;
    merchantOrderId: string;
    expiresAt: string;
    authorizationReference: string;
    bankCategory?: string;
}
export type PaymentAuthorizationOutcome = 'APPROVED' | 'DECLINED' | 'UNKNOWN';
export interface PaymentAuthorizationResult {
    outcome: PaymentAuthorizationOutcome;
    transactionId?: string;
    bankReference?: string;
    declineCode?: string;
    amount?: number;
    currency?: string;
    bankTimestamp?: string;
}
export interface AuthorizationCallbackRequest {
    paymentId: string;
    sessionId: string;
    status: 'AUTHORIZED' | 'DECLINED';
    authorizationReference: string;
    declineCode?: string;
    bankTimestamp: string;
}
export interface AuthorizationCallbackAcknowledgement {
    accepted: true;
}
