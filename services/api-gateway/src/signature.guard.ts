import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
  type RawBodyRequest,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash, verify } from 'node:crypto';
import type { Request } from 'express';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { DOWNSTREAM_SERVICE_KEY } from './downstream-service.decorator.js';
import { NonceStore } from './nonce.store.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { SigningKeyResolver } from './signing-key.types.js';

const DEFAULT_MAX_SKEW_MS = 300_000;
const MAX_NONCE_LENGTH = 128;

@Injectable()
export class SignatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly signingKeyResolver: SigningKeyResolver,
    private readonly nonceStore: NonceStore,
    private readonly circuitBreaker: CircuitBreakerRegistry,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<RawBodyRequest<Request>>();
    const clientId = this.header(request, 'x-client-id');
    const keyId = this.header(request, 'x-key-id');
    const timestamp = this.header(request, 'x-timestamp');
    const nonce = this.header(request, 'x-nonce');
    const signature = this.header(request, 'x-signature');

    if (!clientId || !keyId || !timestamp || !nonce || !signature) {
      throw new UnauthorizedException('Missing request signature headers');
    }

    const maxSkewMs = this.maxSkewMs();
    const timestampMs = Date.parse(timestamp);

    if (
      Number.isNaN(timestampMs) ||
      Math.abs(Date.now() - timestampMs) > maxSkewMs
    ) {
      throw new UnauthorizedException('Stale or invalid request timestamp');
    }

    if (nonce.length > MAX_NONCE_LENGTH) {
      throw new UnauthorizedException('Invalid request nonce');
    }

    const signingKey = await this.signingKeyResolver.resolve(clientId, keyId);
    const now = Date.now();

    if (!signingKey || signingKey.status === 'REVOKED') {
      throw new UnauthorizedException('Unknown or revoked signing key');
    }

    if (
      (signingKey.validFrom !== undefined && now < signingKey.validFrom) ||
      (signingKey.validTo !== undefined && now > signingKey.validTo)
    ) {
      throw new UnauthorizedException(
        'Signing key is not valid at this time',
      );
    }

    const rawBody = request.rawBody ?? Buffer.alloc(0);
    const bodyHash = createHash('sha256').update(rawBody).digest('hex');
    const canonical = [
      request.method.toUpperCase(),
      request.originalUrl,
      timestamp,
      nonce,
      bodyHash,
    ].join('\n');

    let signatureValid = false;

    try {
      signatureValid = verify(
        null,
        Buffer.from(canonical),
        signingKey.keyObject,
        Buffer.from(signature, 'base64url'),
      );
    } catch {
      signatureValid = false;
    }

    if (!signatureValid) {
      throw new UnauthorizedException('Invalid request signature');
    }

    const downstreamService = this.reflector.getAllAndOverride<string>(
      DOWNSTREAM_SERVICE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (downstreamService) {
      this.circuitBreaker.assertAvailable(downstreamService);
    }

    const fresh = await this.nonceStore.consume(
      clientId,
      nonce,
      Math.max(maxSkewMs * 2, 60_000),
    );

    if (!fresh) {
      throw new UnauthorizedException('Replayed request nonce');
    }

    const participant = { clientId, keyId };
    request.participant = participant;

    if (request.requestContext) {
      request.requestContext.participant = participant;
    }

    return true;
  }

  private header(request: Request, name: string): string | undefined {
    const value = request.header(name);

    return value && value.trim().length > 0 ? value.trim() : undefined;
  }

  private maxSkewMs(): number {
    const parsed = Number(
      process.env.SIGNATURE_MAX_SKEW_MS ?? DEFAULT_MAX_SKEW_MS,
    );

    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_SKEW_MS;
  }
}
