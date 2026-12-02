import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { DownstreamService } from './downstream-service.decorator.js';
import {
  PaymentServiceClient,
  type AuthorizationSession,
  type ConfirmPaymentIntentRequest,
  type PaymentIntent,
} from './payment-service.client.js';
import { Public } from './public.decorator.js';

interface CreatePaymentIntentRequest {
  amount: number;
  currency: string;
  merchantOrderId: string;
  expiresAt: string;
  idempotencyKey: string;
  bankCategory?: string;
}

@Controller()
export class AppController {
  constructor(private readonly paymentService: PaymentServiceClient) {}

  @Public()
  @Get('health')
  getHealth() {
    return { service: 'api-gateway', status: 'ok' };
  }

  @Post('v1/payment-intents')
  @HttpCode(HttpStatus.CREATED)
  @DownstreamService('payment-service')
  createPaymentIntent(
    @Req() request: Request,
    @Body() body: CreatePaymentIntentRequest,
  ): Promise<PaymentIntent> {
    const context = request.requestContext;

    if (!context) {
      throw new InternalServerErrorException('Request context is unavailable');
    }

    return this.paymentService.createPaymentIntent(body, context);
  }

  @Post('v1/payment-intents/:paymentId/confirm')
  @HttpCode(HttpStatus.OK)
  @DownstreamService('payment-service')
  confirmPaymentIntent(
    @Req() request: Request,
    @Param('paymentId') paymentId: string,
    @Body() body: ConfirmPaymentIntentRequest,
  ): Promise<PaymentIntent> {
    const context = request.requestContext;

    if (!context) {
      throw new InternalServerErrorException('Request context is unavailable');
    }

    return this.paymentService.confirmPaymentIntent(paymentId, body, context);
  }

  @Post('v1/payment-intents/:paymentId/authorization-session')
  @HttpCode(HttpStatus.CREATED)
  @DownstreamService('payment-service')
  createAuthorizationSession(
    @Req() request: Request,
    @Param('paymentId') paymentId: string,
  ): Promise<AuthorizationSession> {
    const context = request.requestContext;

    if (!context) {
      throw new InternalServerErrorException('Request context is unavailable');
    }

    return this.paymentService.createAuthorizationSession(paymentId, context);
  }
}
