import { BankAdapterClient, type RequestContextHeaders } from './bank-adapter.client.js';
import type { AuthorizationSession } from './authorization-session.types.js';
import type { AuthorizationCallbackRequest, ConfirmPaymentIntentRequest, CreatePaymentIntentRequest, PaymentIntent } from './payment-intent.types.js';
export declare class PaymentIntentService {
    private readonly bankAdapterClient;
    private readonly intents;
    private readonly intentsById;
    private readonly attempts;
    private readonly authorizationSessions;
    constructor(bankAdapterClient: BankAdapterClient);
    create(input: CreatePaymentIntentRequest): PaymentIntent;
    createAuthorizationSession(paymentId: string, context: RequestContextHeaders): Promise<AuthorizationSession>;
    recordAuthorizationCallback(paymentId: string, input: AuthorizationCallbackRequest): PaymentIntent;
    confirm(paymentId: string, input: ConfirmPaymentIntentRequest, context: RequestContextHeaders): Promise<PaymentIntent>;
    private normalize;
    private sameRequest;
    private applyBankResult;
}
