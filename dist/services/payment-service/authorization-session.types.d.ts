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
