var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { BadGatewayException, Injectable } from '@nestjs/common';
let BankAdapterClient = class BankAdapterClient {
    async createAuthorizationSession(input, context) {
        try {
            const response = await this.post('authorization-sessions', input, context);
            return response;
        }
        catch {
            throw new BadGatewayException('Bank authorization service is unavailable');
        }
    }
    async authorizePayment(input, context) {
        try {
            const result = (await this.post('authorize-payment', input, context));
            if (result &&
                ['APPROVED', 'DECLINED', 'UNKNOWN'].includes(result.outcome)) {
                return result;
            }
        }
        catch {
        }
        return { outcome: 'UNKNOWN' };
    }
    async post(path, input, context) {
        const headers = {
            accept: 'application/json',
            'content-type': 'application/json',
        };
        if (context.requestId) {
            headers['x-request-id'] = context.requestId;
        }
        if (context.correlationId) {
            headers['x-correlation-id'] = context.correlationId;
        }
        let response;
        try {
            response = await fetch(`${process.env.BANK_INTEGRATION_SERVICE_URL ?? 'http://localhost:3004'}/${path}`, {
                method: 'POST',
                headers,
                body: JSON.stringify(input),
            });
        }
        catch {
            throw new Error('Bank integration service is unavailable');
        }
        const body = await response.json().catch(() => undefined);
        if (!response.ok) {
            throw new Error('Bank integration service rejected the request');
        }
        return body;
    }
};
BankAdapterClient = __decorate([
    Injectable()
], BankAdapterClient);
export { BankAdapterClient };
//# sourceMappingURL=bank-adapter.client.js.map