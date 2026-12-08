import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { RateLimitExceededException } from './rate-limit.exception.js';
import { RATE_LIMIT_POLICY_KEY } from './rate-limit.policy.js';
import { setRateLimitHeaders } from './rate-limit.response.js';
import { RateLimitService } from './rate-limit.service.js';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimiter: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const participant = request.participant;

    if (!participant) {
      throw new UnauthorizedException('Request is not authenticated');
    }

    const policyName = this.reflector.getAllAndOverride<string>(
      RATE_LIMIT_POLICY_KEY,
      [context.getHandler(), context.getClass()],
    );
    const decision = await this.rateLimiter.consumeClient(
      participant.clientId,
      policyName,
    );

    if (!decision.allowed) {
      throw new RateLimitExceededException(decision);
    }

    setRateLimitHeaders(
      context.switchToHttp().getResponse<Response>(),
      decision,
    );

    return true;
  }
}
