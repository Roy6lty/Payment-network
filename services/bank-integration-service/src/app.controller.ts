import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { AuthorizationSessionService } from './authorization-session.service.js';
import type {
  AuthorizePaymentRequest,
  AuthorizationSession,
  CreateAuthorizationSessionRequest,
  PaymentAuthorizationResult,
} from './authorization-session.types.js';

@Controller()
export class AppController {
  constructor(
    private readonly authorizationSessionService: AuthorizationSessionService,
  ) {}

  @Get('health')
  getHealth() {
    return { service: 'bank-integration-service', status: 'ok' };
  }

  @Post('authorization-sessions')
  @HttpCode(HttpStatus.CREATED)
  createAuthorizationSession(
    @Body() body: CreateAuthorizationSessionRequest,
  ): Promise<AuthorizationSession> {
    return this.authorizationSessionService.create(body);
  }

  @Get('sandbox/authorization-sessions/:sessionId')
  getAuthorizationSession(
    @Param('sessionId') sessionId: string,
  ): Promise<AuthorizationSession> {
    return this.authorizationSessionService.get(sessionId);
  }

  @Post('sandbox/authorization-sessions/:sessionId/approve')
  @HttpCode(HttpStatus.OK)
  approveAuthorizationSession(
    @Param('sessionId') sessionId: string,
  ): Promise<AuthorizationSession> {
    return this.authorizationSessionService.approve(sessionId);
  }

  @Post('sandbox/authorization-sessions/:sessionId/decline')
  @HttpCode(HttpStatus.OK)
  declineAuthorizationSession(
    @Param('sessionId') sessionId: string,
  ): Promise<AuthorizationSession> {
    return this.authorizationSessionService.decline(sessionId);
  }

  @Post('authorize-payment')
  @HttpCode(HttpStatus.OK)
  authorizePayment(
    @Body() body: AuthorizePaymentRequest,
  ): Promise<PaymentAuthorizationResult> {
    return this.authorizationSessionService.authorizePayment(body);
  }
}
