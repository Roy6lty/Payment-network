var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { BadGatewayException, HttpException, HttpStatus, Injectable, } from '@nestjs/common';
let PaymentServiceClient = class PaymentServiceClient {
    async recordAuthorization(input) {
        let response;
        try {
            response = await fetch(`${process.env.PAYMENT_SERVICE_URL ?? 'http://localhost:3003'}/payment-intents/${encodeURIComponent(input.paymentId)}/authorization-callback`, {
                method: 'POST',
                headers: {
                    accept: 'application/json',
                    'content-type': 'application/json',
                },
                body: JSON.stringify(input),
            });
        }
        catch {
            throw new BadGatewayException('Payment service is unavailable');
        }
        if (!response.ok) {
            const body = (await response.json().catch(() => undefined));
            const status = response.status >= HttpStatus.BAD_REQUEST &&
                response.status < HttpStatus.INTERNAL_SERVER_ERROR
                ? response.status
                : HttpStatus.BAD_GATEWAY;
            throw new HttpException(body ?? 'Payment service rejected the authorization callback', status);
        }
    }
};
PaymentServiceClient = __decorate([
    Injectable()
], PaymentServiceClient);
export { PaymentServiceClient };
//# sourceMappingURL=payment-service.client.js.map