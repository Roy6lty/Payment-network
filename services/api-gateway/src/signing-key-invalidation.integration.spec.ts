import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  SIGNING_KEY_REVOCATION_CHANNEL,
  buildSigningKeyRevokedEvent,
  type SigningKeyRef,
} from '@app/signing-key-events';
import {
  createTestKeyPair,
  signatureHeaders,
} from '../../../test/signing-helpers.js';
import { FakeSigningKeyInvalidationRedis } from '../../../test/fake-signing-key-invalidation-redis.js';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { SignatureGuard } from './signature.guard.js';
import { SignatureVerificationException } from './signature-verification.exception.js';
import { SigningKeyInvalidationSubscriber } from './signing-key-invalidation.subscriber.js';
import { IdentitySigningKeyResolver } from './signing-key.resolver.js';

describe('signing-key revocation integration', () => {
  const clientId = 'biz_revocation_integration';
  const keyId = 'key_revocation_integration';
  const path = '/v1/payment-intents';
  const body = { amount: 1000, currency: 'NGN' };
  const keyPair = createTestKeyPair();
  const signingKey: SigningKeyRef = { clientId, keyId };

  let originalFetch: typeof globalThis.fetch;
  let status: 'ACTIVE' | 'REVOKED';
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    status = 'ACTIVE';
    originalFetch = globalThis.fetch;
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        clientId,
        keyId,
        algorithm: 'Ed25519',
        publicKey: keyPair.publicKeyDerBase64,
        status,
      }),
    }));
    globalThis.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('rejects the next signed request after a revocation event', async () => {
    const resolver = new IdentitySigningKeyResolver();
    const redis = new FakeSigningKeyInvalidationRedis();
    const subscriber = new SigningKeyInvalidationSubscriber(resolver, redis);
    const reflector = {
      getAllAndOverride: vi.fn(() => undefined),
    } as unknown as Reflector;
    const circuitBreaker = {
      assertAvailable: vi.fn(),
    } as unknown as CircuitBreakerRegistry;
    const guard = new SignatureGuard(reflector, resolver, circuitBreaker);

    await subscriber.onModuleInit();

    const rawBody = Buffer.from(JSON.stringify(body));
    const firstHeaders = signatureHeaders(keyPair.privateKey, {
      clientId,
      keyId,
      method: 'POST',
      path,
      body,
      nonce: 'nonce-before-revocation',
    });

    await expect(
      guard.canActivate(context(firstHeaders, rawBody)),
    ).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    status = 'REVOKED';
    await expect(
      redis.publish(
        SIGNING_KEY_REVOCATION_CHANNEL,
        JSON.stringify(buildSigningKeyRevokedEvent(signingKey)),
      ),
    ).resolves.toBe(1);

    const secondHeaders = signatureHeaders(keyPair.privateKey, {
      clientId,
      keyId,
      method: 'POST',
      path,
      body,
      nonce: 'nonce-after-revocation',
    });

    await expect(
      guard.canActivate(context(secondHeaders, rawBody)),
    ).rejects.toThrow(SignatureVerificationException);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await subscriber.onModuleDestroy();
  });

  function context(
    headers: Record<string, string>,
    rawBody: Buffer,
  ): ExecutionContext {
    const request = {
      method: 'POST',
      originalUrl: path,
      rawBody,
      header(name: string) {
        return headers[name.toLowerCase()];
      },
    } as unknown as Request;

    return {
      getHandler: () => function handler() {},
      getClass: () => class TestController {},
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }
});
