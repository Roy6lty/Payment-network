import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
  type RawBodyRequest,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash, verify } from 'node:crypto';
import type { Request } from 'express';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { DOWNSTREAM_SERVICE_KEY } from './downstream-service.decorator.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { SignatureVerificationException } from './signature-verification.exception.js';
import {
  MAX_NONCE_LENGTH,
  signatureMaxSkewMs,
} from './signature.util.js';
import { SigningKeyResolver } from './signing-key.types.js';

interface VerifiedRequest {
  clientId: string;
  keyId: string;
}

@Injectable()
export class SignatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly signingKeyResolver: SigningKeyResolver,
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
    const verified = await this.verifySignature(request);
    const downstreamService = this.reflector.getAllAndOverride<string>(
      DOWNSTREAM_SERVICE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (downstreamService) {
      this.circuitBreaker.assertAvailable(downstreamService);
    }

    const participant = {
      clientId: verified.clientId,
      keyId: verified.keyId,
    };
    request.participant = participant;

    if (request.requestContext) {
      request.requestContext.participant = participant;
    }

    return true;
  }

  private async verifySignature(
    request: RawBodyRequest<Request>,
  ): Promise<VerifiedRequest> {
    const clientId = this.header(request, 'x-client-id');
    const keyId = this.header(request, 'x-key-id');
    const timestamp = this.header(request, 'x-timestamp');
    const nonce = this.header(request, 'x-nonce');
    const signature = this.header(request, 'x-signature');

    if (!clientId || !keyId || !timestamp || !nonce || !signature) {
      throw new SignatureVerificationException(
        'Missing request signature headers',
      );
    }

    const maxSkewMs = signatureMaxSkewMs();
    const timestampMs = Date.parse(timestamp);

    if (
      Number.isNaN(timestampMs) ||
      Math.abs(Date.now() - timestampMs) > maxSkewMs
    ) {
      throw new SignatureVerificationException(
        'Stale or invalid request timestamp',
      );
    }

    if (nonce.length > MAX_NONCE_LENGTH) {
      throw new SignatureVerificationException('Invalid request nonce');
    }

    const signingKey = await this.signingKeyResolver.resolve(clientId, keyId);
    const now = Date.now();

    if (!signingKey || signingKey.status === 'REVOKED') {
      throw new SignatureVerificationException(
        'Unknown or revoked signing key',
      );
    }

    if (
      (signingKey.validFrom !== undefined && now < signingKey.validFrom) ||
      (signingKey.validTo !== undefined && now > signingKey.validTo)
    ) {
      throw new SignatureVerificationException(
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
      throw new SignatureVerificationException('Invalid request signature');
    }

    return { clientId, keyId };
  }

  private header(request: Request, name: string): string | undefined {
    const value = request.header(name);

    return value && value.trim().length > 0 ? value.trim() : undefined;
  }
}
