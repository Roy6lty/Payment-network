import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

@Injectable()
export class AdminTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const token = process.env.IDENTITY_ADMIN_TOKEN?.trim();

    if (!token) {
      throw new NotFoundException();
    }

    const request = context.switchToHttp().getRequest<Request>();
    const authorization = request.header('authorization');

    if (
      !authorization ||
      !constantTimeEqual(authorization, `Bearer ${token}`)
    ) {
      throw new UnauthorizedException('Invalid admin token');
    }

    return true;
  }
}

function constantTimeEqual(actual: string, expected: string): boolean {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);

  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}
