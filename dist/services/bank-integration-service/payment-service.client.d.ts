import type { AuthorizationCallbackRequest } from './authorization-session.types.js';
export declare class PaymentServiceClient {
    recordAuthorization(input: AuthorizationCallbackRequest): Promise<void>;
}
