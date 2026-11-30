var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { BadGatewayException, HttpException, HttpStatus, Injectable, } from '@nestjs/common';
let PaymentServiceClient = class PaymentServiceClient {
    async createPaymentIntent(input, context) {
        return this.post('payment-intents', input, context);
    }
    async confirmPaymentIntent(paymentId, input, context) {
        return this.post(`payment-intents/${encodeURIComponent(paymentId)}/confirm`, input, context);
    }
    async createAuthorizationSession(paymentId, context) {
        return this.post(`payment-intents/${encodeURIComponent(paymentId)}/authorization-session`, {}, context);
    }
    async post(path, input, context) {
        let response;
        const headers = {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-request-id': context.requestId,
            'x-correlation-id': context.correlationId,
        };
        if (context.participant) {
            headers['x-participant-id'] = context.participant.clientId;
            headers['x-participant-key-id'] = context.participant.keyId;
        }
        try {
            response = await fetch(`${process.env.PAYMENT_SERVICE_URL ?? 'http://localhost:3003'}/${path}`, {
                method: 'POST',
                headers,
                body: JSON.stringify(input),
            });
        }
        catch {
            throw new BadGatewayException('Payment service is unavailable');
        }
        const body = (await response.json().catch(() => undefined));
        if (!response.ok) {
            const status = response.status >= HttpStatus.BAD_REQUEST &&
                response.status < HttpStatus.INTERNAL_SERVER_ERROR
                ? response.status
                : HttpStatus.BAD_GATEWAY;
            throw new HttpException(body ?? 'Payment service request failed', status);
        }
        return body;
    }
};
PaymentServiceClient = __decorate([
    Injectable()
], PaymentServiceClient);
export { PaymentServiceClient };
//# sourceMappingURL=payment-service.client.js.map