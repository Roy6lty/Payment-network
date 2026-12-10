import { Module } from '@nestjs/common';
import { AdminTokenGuard } from './admin-token.guard.js';
import { AppController } from './app.controller.js';
import {
  SigningKeyEventPublisher,
  createSigningKeyEventPublisher,
} from './signing-key-event.publisher.js';
import { SigningKeyRevocationController } from './signing-key-revocation.controller.js';
import { SigningKeyStore } from './signing-key.store.js';

@Module({
  controllers: [AppController, SigningKeyRevocationController],
  providers: [
    SigningKeyStore,
    AdminTokenGuard,
    {
      provide: SigningKeyEventPublisher,
      useFactory: () => createSigningKeyEventPublisher(),
    },
  ],
})
export class AppModule {}
