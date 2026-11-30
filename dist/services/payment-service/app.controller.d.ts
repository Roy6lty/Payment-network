import type { AuthorizationSession } from './authorization-session.types.js';
import { PaymentIntentService } from './payment-intent.service.js';
import type { AuthorizationCallbackRequest, ConfirmPaymentIntentRequest, CreatePaymentIntentRequest, PaymentIntent } from './payment-intent.types.js';
export declare class AppController {
    private readonly paymentIntentService;
    constructor(paymentIntentService: PaymentIntentService);
    getHealth(): {
        service: string;
        status: string;
    };
    createPaymentIntent(body: CreatePaymentIntentRequest): PaymentIntent;
    confirmPaymentIntent(paymentId: string, body: ConfirmPaymentIntentRequest, requestId?: string, correlationId?: string): Promise<PaymentIntent>;
    createAuthorizationSession(paymentId: string, requestId?: string, correlationId?: string): Promise<AuthorizationSession>;
    recordAuthorizationCallback(paymentId: string, body: AuthorizationCallbackRequest): PaymentIntent;
}
