var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Injectable } from '@nestjs/common';
import { DEFAULT_BANK_CATEGORY } from './bank-adapter.types.js';
let SandboxBankAdapter = class SandboxBankAdapter {
    category = DEFAULT_BANK_CATEGORY;
    async createAuthorizationSession(input) {
        return this.request('authorization-sessions', 'POST', input);
    }
    async authorizePayment(input) {
        try {
            const result = await this.request('authorize-payment', 'POST', input);
            return {
                outcome: result.status,
                transactionId: result.transaction_id,
                bankReference: result.bank_reference,
                declineCode: result.reason_code,
                amount: result.amount,
                currency: result.currency,
                bankTimestamp: result.bank_timestamp,
            };
        }
        catch {
            return {
                outcome: 'UNKNOWN',
                amount: input.amount,
                currency: input.currency,
            };
        }
    }
    async getAuthorizationSession(sessionId) {
        return this.request(`sandbox/authorization-sessions/${encodeURIComponent(sessionId)}`, 'GET');
    }
    async approveAuthorizationSession(sessionId) {
        return this.request(`sandbox/authorization-sessions/${encodeURIComponent(sessionId)}/approve`, 'POST');
    }
    async declineAuthorizationSession(sessionId) {
        return this.request(`sandbox/authorization-sessions/${encodeURIComponent(sessionId)}/decline`, 'POST');
    }
    async request(path, method, input) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), Number(process.env.BANK_ADAPTER_TIMEOUT_MS ?? 2000));
        try {
            const options = {
                method,
                headers: {
                    accept: 'application/json',
                    'content-type': 'application/json',
                },
                signal: controller.signal,
            };
            if (input) {
                options.body = JSON.stringify(input);
            }
            const response = await fetch(`${process.env.SANDBOX_BANK_URL ?? 'http://localhost:3005'}/${path}`, options);
            const body = (await response.json().catch(() => undefined));
            if (!response.ok || body === undefined) {
                throw new Error('Sandbox bank rejected the request');
            }
            return body;
        }
        finally {
            clearTimeout(timeout);
        }
    }
};
SandboxBankAdapter = __decorate([
    Injectable()
], SandboxBankAdapter);
export { SandboxBankAdapter };
//# sourceMappingURL=sandbox-bank.adapter.js.map