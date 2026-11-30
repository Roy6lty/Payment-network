import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AuthorizationCallbackController } from './authorization-callback.controller.js';
import { AuthorizationCallbackService } from './authorization-callback.service.js';
import { AuthorizationSessionService } from './authorization-session.service.js';
import { BankAdapterRegistry } from './bank-adapter.registry.js';
import { PaymentServiceClient } from './payment-service.client.js';
import { SandboxBankAdapter } from './sandbox-bank.adapter.js';

@Module({
  controllers: [AppController, AuthorizationCallbackController],
  providers: [
    AuthorizationSessionService,
    BankAdapterRegistry,
    SandboxBankAdapter,
    PaymentServiceClient,
    AuthorizationCallbackService,
  ],
})
export class AppModule {}
