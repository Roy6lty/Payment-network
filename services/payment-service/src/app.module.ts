import {
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import {
  TelemetryExceptionInterceptor,
  TelemetryMiddleware,
} from '@app/telemetry';
import { AppController } from './app.controller.js';
import { BankAdapterClient } from './bank-adapter.client.js';
import { PaymentIntentService } from './payment-intent.service.js';

@Module({
  controllers: [AppController],
  providers: [
    BankAdapterClient,
    PaymentIntentService,
    { provide: APP_INTERCEPTOR, useClass: TelemetryExceptionInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TelemetryMiddleware).forRoutes('*');
  }
}
