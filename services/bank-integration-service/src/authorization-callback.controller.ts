import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { AuthorizationCallbackService } from './authorization-callback.service.js';
import type {
  AuthorizationCallbackAcknowledgement,
  AuthorizationCallbackRequest,
} from './authorization-session.types.js';

@Controller()
export class AuthorizationCallbackController {
  constructor(
    private readonly authorizationCallbackService: AuthorizationCallbackService,
  ) {}

  @Post('authorization-callbacks')
  @HttpCode(HttpStatus.OK)
  handleAuthorizationCallback(
    @Body() body: AuthorizationCallbackRequest,
  ): Promise<AuthorizationCallbackAcknowledgement> {
    return this.authorizationCallbackService.handle(body);
  }
}
