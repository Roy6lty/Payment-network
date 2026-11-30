import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { SandboxBankService } from './sandbox-bank.service.js';
import type {
  AuthorizePaymentRequest,
  CreateAuthorizationSessionRequest,
} from './sandbox-bank.types.js';

@Controller()
export class AppController {
  constructor(private readonly sandboxBankService: SandboxBankService) {}

  @Get('health')
  getHealth() {
    return { service: 'sandbox-bank', status: 'ok' };
  }

  @Post('authorization-sessions')
  @HttpCode(HttpStatus.CREATED)
  createAuthorizationSession(
    @Body() body: CreateAuthorizationSessionRequest,
  ) {
    return this.sandboxBankService.createAuthorizationSession(body);
  }

  @Get('sandbox/authorization-sessions/:sessionId')
  getAuthorizationSession(@Param('sessionId') sessionId: string) {
    return this.sandboxBankService.getAuthorizationSession(sessionId);
  }

  @Post('sandbox/authorization-sessions/:sessionId/approve')
  @HttpCode(HttpStatus.OK)
  approveAuthorizationSession(@Param('sessionId') sessionId: string) {
    return this.sandboxBankService.approveAuthorizationSession(sessionId);
  }

  @Post('sandbox/authorization-sessions/:sessionId/decline')
  @HttpCode(HttpStatus.OK)
  declineAuthorizationSession(@Param('sessionId') sessionId: string) {
    return this.sandboxBankService.declineAuthorizationSession(sessionId);
  }

  @Post('authorize-payment')
  @HttpCode(HttpStatus.OK)
  authorizePayment(@Body() body: AuthorizePaymentRequest) {
    return this.sandboxBankService.authorizePayment(body);
  }
}
