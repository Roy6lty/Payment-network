import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { RetryAfterExceptionFilter } from './downstream-exception.filter.js';
import { InMemoryNonceStore, NonceStore } from './nonce.store.js';
import { PaymentServiceClient } from './payment-service.client.js';
import { RequestContextMiddleware } from './request-context.middleware.js';
import { SignatureGuard } from './signature.guard.js';
import { IdentitySigningKeyResolver } from './signing-key.resolver.js';
import { SigningKeyResolver } from './signing-key.types.js';

@Module({
  controllers: [AppController],
  providers: [
    PaymentServiceClient,
    {
      provide: CircuitBreakerRegistry,
      useFactory: () => new CircuitBreakerRegistry(),
    },
    { provide: SigningKeyResolver, useClass: IdentitySigningKeyResolver },
    { provide: NonceStore, useClass: InMemoryNonceStore },
    { provide: APP_GUARD, useClass: SignatureGuard },
    { provide: APP_FILTER, useClass: RetryAfterExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
