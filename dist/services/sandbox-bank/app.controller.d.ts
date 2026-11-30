import { SandboxBankService } from './sandbox-bank.service.js';
import type { AuthorizePaymentRequest, CreateAuthorizationSessionRequest } from './sandbox-bank.types.js';
export declare class AppController {
    private readonly sandboxBankService;
    constructor(sandboxBankService: SandboxBankService);
    getHealth(): {
        service: string;
        status: string;
    };
    createAuthorizationSession(body: CreateAuthorizationSessionRequest): import("./sandbox-bank.types.js").AuthorizationSession;
    getAuthorizationSession(sessionId: string): import("./sandbox-bank.types.js").AuthorizationSession;
    approveAuthorizationSession(sessionId: string): Promise<import("./sandbox-bank.types.js").AuthorizationSession>;
    declineAuthorizationSession(sessionId: string): Promise<import("./sandbox-bank.types.js").AuthorizationSession>;
    authorizePayment(body: AuthorizePaymentRequest): import("./sandbox-bank.types.js").RawAuthorizationResult;
}
