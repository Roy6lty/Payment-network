import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import type { RequestContextHeaders } from './bank-adapter.client.js';
import { setPaymentId } from '@app/telemetry';
import type { AuthorizationSession } from './authorization-session.types.js';
import { PaymentIntentService } from './payment-intent.service.js';
import type {
  AuthorizationCallbackRequest,
  ConfirmPaymentIntentRequest,
  CreatePaymentIntentRequest,
  PaymentIntent,
} from './payment-intent.types.js';

@Controller()
export class AppController {
  constructor(private readonly paymentIntentService: PaymentIntentService) {}

  @Get('health')
  getHealth() {
    return { service: 'payment-service', status: 'ok' };
  }

  @Post('payment-intents')
  @HttpCode(HttpStatus.CREATED)
  createPaymentIntent(
    @Body() body: CreatePaymentIntentRequest,
  ): PaymentIntent {
    const intent = this.paymentIntentService.create(body);
    setPaymentId(intent.paymentId);
    return intent;
  }

  @Post('payment-intents/:paymentId/confirm')
  @HttpCode(HttpStatus.OK)
  confirmPaymentIntent(
    @Param('paymentId') paymentId: string,
    @Body() body: ConfirmPaymentIntentRequest,
    @Headers('x-request-id') requestId?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<PaymentIntent> {
    setPaymentId(paymentId);
    const context: RequestContextHeaders = { requestId, correlationId };
    return this.paymentIntentService.confirm(paymentId, body, context);
  }

  @Post('payment-intents/:paymentId/authorization-session')
  @HttpCode(HttpStatus.CREATED)
  createAuthorizationSession(
    @Param('paymentId') paymentId: string,
    @Headers('x-request-id') requestId?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<AuthorizationSession> {
    setPaymentId(paymentId);
    const context: RequestContextHeaders = { requestId, correlationId };
    return this.paymentIntentService.createAuthorizationSession(
      paymentId,
      context,
    );
  }

  @Post('payment-intents/:paymentId/authorization-callback')
  @HttpCode(HttpStatus.OK)
  recordAuthorizationCallback(
    @Param('paymentId') paymentId: string,
    @Body() body: AuthorizationCallbackRequest,
  ): PaymentIntent {
    return this.paymentIntentService.recordAuthorizationCallback(
      paymentId,
      body,
    );
  }
}
