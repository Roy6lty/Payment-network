import type { AuthorizationCallbackAcknowledgement, AuthorizationCallbackRequest } from './authorization-session.types.js';
import { PaymentServiceClient } from './payment-service.client.js';
export declare class AuthorizationCallbackService {
    private readonly paymentServiceClient;
    constructor(paymentServiceClient: PaymentServiceClient);
    handle(input: AuthorizationCallbackRequest): Promise<AuthorizationCallbackAcknowledgement>;
    private validate;
    private isRequiredString;
}
