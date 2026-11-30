var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AuthorizationCallbackController } from './authorization-callback.controller.js';
import { AuthorizationCallbackService } from './authorization-callback.service.js';
import { AuthorizationSessionService } from './authorization-session.service.js';
import { BankAdapterRegistry } from './bank-adapter.registry.js';
import { PaymentServiceClient } from './payment-service.client.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';
let AppModule = class AppModule {
};
AppModule = __decorate([
    Module({
        controllers: [AppController, AuthorizationCallbackController],
        providers: [
            AuthorizationSessionService,
            BankAdapterRegistry,
            SandboxBankAdapter,
            PaymentServiceClient,
            AuthorizationCallbackService,
        ],
    })
], AppModule);
export { AppModule };
//# sourceMappingURL=app.module.js.map