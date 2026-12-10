import {
  MiddlewareConsumer,
  Module,
  NestModule,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import {
  TelemetryExceptionInterceptor,
  TelemetryMiddleware,
} from '@app/telemetry';
import { AppController } from './app.controller.js';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { RetryAfterExceptionFilter } from './downstream-exception.filter.js';
import { FailedSignatureRateLimitFilter } from './failed-signature-rate-limit.filter.js';
import { NonceGuard } from './nonce.guard.js';
import { createNonceStore } from './nonce-store.factory.js';
import { NonceStore } from './nonce.store.js';
import { PaymentServiceClient } from './payment-service.client.js';
import { RateLimitExceptionFilter } from './rate-limit.exception.filter.js';
import { createRateLimitStore } from './rate-limit.factory.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RateLimitPolicies } from './rate-limit.policy.js';
import { RateLimitService } from './rate-limit.service.js';
import { RateLimitStore } from './rate-limit.store.js';
import { SignatureGuard } from './signature.guard.js';
import {
  SigningKeyInvalidationSubscriber,
  createSigningKeyInvalidationSubscriber,
} from './signing-key-invalidation.subscriber.js';
import { IdentitySigningKeyResolver } from './signing-key.resolver.js';
import { SigningKeyResolver } from './signing-key.types.js';

@Module({
  controllers: [AppController],
  providers: [
    PaymentServiceClient,
    { provide: CircuitBreakerRegistry, useFactory: () => new CircuitBreakerRegistry() },
    RateLimitPolicies,
    RateLimitService,
    { provide: RateLimitStore, useFactory: () => createRateLimitStore() },
    { provide: SigningKeyResolver, useClass: IdentitySigningKeyResolver },
    {
      provide: SigningKeyInvalidationSubscriber,
      useFactory: (resolver: SigningKeyResolver) =>
        createSigningKeyInvalidationSubscriber(resolver),
      inject: [SigningKeyResolver],
    },
    { provide: NonceStore, useFactory: () => createNonceStore() },
    { provide: APP_GUARD, useClass: SignatureGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: NonceGuard },
    { provide: APP_FILTER, useClass: RetryAfterExceptionFilter },
    { provide: APP_FILTER, useClass: RateLimitExceptionFilter },
    { provide: APP_FILTER, useClass: FailedSignatureRateLimitFilter },
    { provide: APP_INTERCEPTOR, useClass: TelemetryExceptionInterceptor },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TelemetryMiddleware).forRoutes('*');
  }
}
