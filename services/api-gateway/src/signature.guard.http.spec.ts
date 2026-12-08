import { ServiceUnavailableException } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  createTestKeyPair,
  signatureHeaders,
} from '../../../test/signing-helpers.js';
import { AppModule } from './app.module.js';
import { NonceStore } from './nonce.store.js';
import {
  SigningKeyResolver,
  type ResolvedSigningKey,
} from './signing-key.types.js';

describe('API Gateway signature guard', () => {
  let app: INestApplication;
  let resolveKey: (
    clientId: string,
    keyId: string,
  ) => Promise<ResolvedSigningKey | null>;
  let originalFetch: typeof globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;

  const keyPair = createTestKeyPair();
  const clientId = 'biz_guard_test';
  const keyId = 'key_guard_test';
  const path = '/v1/payment-intents';
  const body = {
    amount: 1000,
    currency: 'NGN',
    merchantOrderId: 'order-guard',
    expiresAt: '2099-01-01T00:00:00.000Z',
    idempotencyKey: 'guard-1',
  };

  const signed = (options: { timestamp?: string } = {}) =>
    signatureHeaders(keyPair.privateKey, {
      clientId,
      keyId,
      method: 'POST',
      path,
      body,
      timestamp: options.timestamp,
    });

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SigningKeyResolver)
      .useValue({ resolve: (c: string, k: string) => resolveKey(c, k) })
      .compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    await app.init();
  });

  beforeEach(() => {
    resolveKey = async (resolvedClientId, resolvedKeyId) => ({
      clientId: resolvedClientId,
      keyId: resolvedKeyId,
      keyObject: keyPair.publicKey,
      status: 'ACTIVE',
    });
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        ...body,
        paymentId: 'pay_guard',
        status: 'CREATED',
      }),
    });
    originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts a valid signature', async () => {
    const response = await request(app.getHttpServer())
      .post(path)
      .set(signed())
      .send(body)
      .expect(201);

    expect(response.body.paymentId).toBe('pay_guard');
  });

  it('rejects requests without signature headers', async () => {
    await request(app.getHttpServer()).post(path).send(body).expect(401);
  });

  it('rejects an invalid signature', async () => {
    const headers = signed();
    headers['x-signature'] = Buffer.alloc(64).toString('base64url');

    await request(app.getHttpServer())
      .post(path)
      .set(headers)
      .send(body)
      .expect(401);
  });

  it('rejects a stale timestamp', async () => {
    const headers = signed({
      timestamp: new Date(Date.now() - 10 * 60_000).toISOString(),
    });

    await request(app.getHttpServer())
      .post(path)
      .set(headers)
      .send(body)
      .expect(401);
  });

  it('rejects a replayed nonce', async () => {
    const headers = signed();

    await request(app.getHttpServer())
      .post(path)
      .set(headers)
      .send(body)
      .expect(201);

    await request(app.getHttpServer())
      .post(path)
      .set(headers)
      .send(body)
      .expect(401);
  });

  it('rejects an unknown signing key', async () => {
    resolveKey = async () => null;

    await request(app.getHttpServer())
      .post(path)
      .set(signed())
      .send(body)
      .expect(401);
  });

  it('rejects a revoked signing key', async () => {
    resolveKey = async (resolvedClientId, resolvedKeyId) => ({
      clientId: resolvedClientId,
      keyId: resolvedKeyId,
      keyObject: keyPair.publicKey,
      status: 'REVOKED',
    });

    await request(app.getHttpServer())
      .post(path)
      .set(signed())
      .send(body)
      .expect(401);
  });

  it('fails closed when the identity service is unavailable', async () => {
    resolveKey = async () => {
      throw new ServiceUnavailableException('Identity service is unavailable');
    };

    await request(app.getHttpServer())
      .post(path)
      .set(signed())
      .send(body)
      .expect(503);
  });

  it('fails closed when the nonce store is unavailable', async () => {
    const nonceStore = app.get(NonceStore);
    const consume = vi
      .spyOn(nonceStore, 'consume')
      .mockRejectedValue(new Error('redis unavailable'));

    try {
      await request(app.getHttpServer())
        .post(path)
        .set(signed())
        .send(body)
        .expect(503);
    } finally {
      consume.mockRestore();
    }
  });

  it('keeps the health endpoint public', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);
  });
});
