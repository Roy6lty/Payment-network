var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nestjs/common';
import { BankAdapterRegistry } from './bank-adapter.registry.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';
let AuthorizationSessionService = class AuthorizationSessionService {
    bankAdapterRegistry;
    sandboxBankAdapter;
    constructor(bankAdapterRegistry, sandboxBankAdapter) {
        this.bankAdapterRegistry = bankAdapterRegistry;
        this.sandboxBankAdapter = sandboxBankAdapter;
    }
    create(input) {
        return this.bankAdapterRegistry
            .get(input.bankCategory)
            .createAuthorizationSession(input);
    }
    approve(sessionId) {
        return this.sandboxBankAdapter.approveAuthorizationSession(sessionId);
    }
    decline(sessionId) {
        return this.sandboxBankAdapter.declineAuthorizationSession(sessionId);
    }
    authorizePayment(input) {
        return this.bankAdapterRegistry
            .get(input.bankCategory)
            .authorizePayment(input);
    }
    get(sessionId) {
        return this.sandboxBankAdapter.getAuthorizationSession(sessionId);
    }
};
AuthorizationSessionService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [BankAdapterRegistry,
        SandboxBankAdapter])
], AuthorizationSessionService);
export { AuthorizationSessionService };
//# sourceMappingURL=authorization-session.service.js.map