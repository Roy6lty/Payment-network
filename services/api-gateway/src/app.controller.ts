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
import { setPaymentId } from '@app/telemetry';
import { ConfirmPaymentIntentDto } from './dto/confirm-payment-intent.dto.js';
import { CreatePaymentIntentDto } from './dto/create-payment-intent.dto.js';
import { DownstreamService } from './downstream-service.decorator.js';
import {
  PaymentServiceClient,
  type AuthorizationSession,
  type PaymentIntent,
} from './payment-service.client.js';
import { Public } from './public.decorator.js';
import { RateLimit } from './rate-limit.policy.js';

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
  @RateLimit('payment-intent-create')
  createPaymentIntent(
    @Req() request: Request,
    @Body() body: CreatePaymentIntentDto,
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
  @RateLimit('payment-intent-confirm')
  confirmPaymentIntent(
    @Req() request: Request,
    @Param('paymentId') paymentId: string,
    @Body() body: ConfirmPaymentIntentDto,
  ): Promise<PaymentIntent> {
    const context = request.requestContext;

    if (!context) {
      throw new InternalServerErrorException('Request context is unavailable');
    }

    setPaymentId(paymentId);

    return this.paymentService.confirmPaymentIntent(paymentId, body, context);
  }

  @Post('v1/payment-intents/:paymentId/authorization-session')
  @HttpCode(HttpStatus.CREATED)
  @DownstreamService('payment-service')
  @RateLimit('authorization-session')
  createAuthorizationSession(
    @Req() request: Request,
    @Param('paymentId') paymentId: string,
  ): Promise<AuthorizationSession> {
    const context = request.requestContext;

    if (!context) {
      throw new InternalServerErrorException('Request context is unavailable');
    }

    setPaymentId(paymentId);

    return this.paymentService.createAuthorizationSession(paymentId, context);
  }
}
