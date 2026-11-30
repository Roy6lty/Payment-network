import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { BankAdapterClient } from './bank-adapter.client.js';
import { PaymentIntentService } from './payment-intent.service.js';

@Module({
  controllers: [AppController],
  providers: [BankAdapterClient, PaymentIntentService],
})
export class AppModule {}
