import { SandboxBankService } from './sandbox-bank.service.js';
interface AuthorizationDecision {
    action?: string;
    otp?: string;
}
export declare class AuthorizationPageController {
    private readonly sandboxBankService;
    constructor(sandboxBankService: SandboxBankService);
    getAuthorizationPage(sessionId: string): string;
    decideAuthorization(sessionId: string, body: AuthorizationDecision): Promise<string>;
    private render;
    private renderError;
    private page;
    private errorMessage;
    private escape;
}
export {};
