import { AuthorizationCallbackService } from './authorization-callback.service.js';
import type { AuthorizationCallbackAcknowledgement, AuthorizationCallbackRequest } from './authorization-session.types.js';
export declare class AuthorizationCallbackController {
    private readonly authorizationCallbackService;
    constructor(authorizationCallbackService: AuthorizationCallbackService);
    handleAuthorizationCallback(body: AuthorizationCallbackRequest): Promise<AuthorizationCallbackAcknowledgement>;
}
