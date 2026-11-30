import { AuthorizationSessionService } from './authorization-session.service.js';
import type { AuthorizePaymentRequest, AuthorizationSession, CreateAuthorizationSessionRequest, PaymentAuthorizationResult } from './authorization-session.types.js';
export declare class AppController {
    private readonly authorizationSessionService;
    constructor(authorizationSessionService: AuthorizationSessionService);
    getHealth(): {
        service: string;
        status: string;
    };
    createAuthorizationSession(body: CreateAuthorizationSessionRequest): Promise<AuthorizationSession>;
    getAuthorizationSession(sessionId: string): Promise<AuthorizationSession>;
    approveAuthorizationSession(sessionId: string): Promise<AuthorizationSession>;
    declineAuthorizationSession(sessionId: string): Promise<AuthorizationSession>;
    authorizePayment(body: AuthorizePaymentRequest): Promise<PaymentAuthorizationResult>;
}
