var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { InMemoryNonceStore, NonceStore } from './nonce.store.js';
import { PaymentServiceClient } from './payment-service.client.js';
import { RequestContextMiddleware } from './request-context.middleware.js';
import { SignatureGuard } from './signature.guard.js';
import { IdentitySigningKeyResolver } from './signing-key.resolver.js';
import { SigningKeyResolver } from './signing-key.types.js';
let AppModule = class AppModule {
    configure(consumer) {
        consumer.apply(RequestContextMiddleware).forRoutes('*');
    }
};
AppModule = __decorate([
    Module({
        controllers: [AppController],
        providers: [
            PaymentServiceClient,
            { provide: SigningKeyResolver, useClass: IdentitySigningKeyResolver },
            { provide: NonceStore, useClass: InMemoryNonceStore },
            { provide: APP_GUARD, useClass: SignatureGuard },
        ],
    })
], AppModule);
export { AppModule };
//# sourceMappingURL=app.module.js.map