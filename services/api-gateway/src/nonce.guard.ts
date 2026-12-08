import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { NonceStore } from './nonce.store.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { nonceTtlMs } from './signature.util.js';

@Injectable()
export class NonceGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly nonceStore: NonceStore,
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

    const nonce = request.header('x-nonce');

    if (!nonce) {
      throw new UnauthorizedException('Missing request nonce');
    }

    let fresh: boolean;

    try {
      fresh = await this.nonceStore.consume(
        participant.clientId,
        nonce,
        nonceTtlMs(),
      );
    } catch {
      throw new ServiceUnavailableException('Nonce store is unavailable');
    }

    if (!fresh) {
      throw new UnauthorizedException('Replayed request nonce');
    }

    return true;
  }
}
