export interface CreateAuthorizationSessionRequest {
    paymentId: string;
    amount: number;
    currency: string;
    merchantOrderId: string;
    expiresAt: string;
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
}
export interface RawAuthorizationResult {
    status: 'APPROVED' | 'DECLINED';
    transaction_id?: string;
    bank_reference?: string;
    reason_code?: string;
    amount: number;
    currency: string;
    bank_timestamp: string;
}
