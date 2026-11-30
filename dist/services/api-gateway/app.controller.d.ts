import type { Request } from 'express';
import { PaymentServiceClient, type AuthorizationSession, type ConfirmPaymentIntentRequest, type PaymentIntent } from './payment-service.client.js';
interface CreatePaymentIntentRequest {
    amount: number;
    currency: string;
    merchantOrderId: string;
    expiresAt: string;
    idempotencyKey: string;
    bankCategory?: string;
}
export declare class AppController {
    private readonly paymentService;
    constructor(paymentService: PaymentServiceClient);
    getHealth(): {
        service: string;
        status: string;
    };
    createPaymentIntent(request: Request, body: CreatePaymentIntentRequest): Promise<PaymentIntent>;
    confirmPaymentIntent(request: Request, paymentId: string, body: ConfirmPaymentIntentRequest): Promise<PaymentIntent>;
    createAuthorizationSession(request: Request, paymentId: string): Promise<AuthorizationSession>;
}
export {};
