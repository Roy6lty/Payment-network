import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import {
  createTestKeyPair,
  signatureHeaders,
} from '../../../test/signing-helpers.js';
import { AppModule } from './app.module.js';
import { configureHttp } from './configure-app.js';
import {
  InMemoryRateLimitStore,
  RateLimitStore,
} from './rate-limit.store.js';
import { SigningKeyResolver } from './signing-key.types.js';

const RATE_LIMIT_ENV = [
  'RATE_LIMIT_STORE',
  'RATE_LIMIT_WINDOW_MS',
  'RATE_LIMIT_GLOBAL_LIMIT',
  'RATE_LIMIT_CREATE_LIMIT',
  'RATE_LIMIT_CONFIRM_LIMIT',
  'RATE_LIMIT_AUTHORIZATION_LIMIT',
  'RATE_LIMIT_FAILED_SIGNATURE_LIMIT',
  'RATE_LIMIT_BURST_RATIO',
] as const;

describe('API Gateway rate limiting', () => {
  let app: INestApplication;
  let fetchMock: ReturnType<typeof vi.fn>;
  let originalFetch: typeof globalThis.fetch;
  const originalEnv = new Map<string, string | undefined>();
  const keyPair = createTestKeyPair();
  const keyId = 'key_rate_test';
  const createPath = '/v1/payment-intents';
  const confirmPath = '/v1/payment-intents/pay_rate/confirm';

  const createBody = (suffix: string) => ({
    amount: 1000,
    currency: 'NGN',
    merchantOrderId: `order-${suffix}`,
    expiresAt: '2099-01-01T00:00:00.000Z',
    idempotencyKey: `idempotency-${suffix}`,
  });

  const confirmBody = (suffix: string) => ({
    authorizationReference: `auth-${suffix}`,
  });

  const headersFor = (
    path: string,
    body: object,
    clientId: string,
    nonce?: string,
  ) =>
    signatureHeaders(keyPair.privateKey, {
      clientId,
      keyId,
      method: 'POST',
      path,
      body,
      nonce,
    });

  beforeAll(async () => {
    for (const key of RATE_LIMIT_ENV) {
      originalEnv.set(key, process.env[key]);
    }

    process.env.RATE_LIMIT_STORE = 'memory';
    process.env.RATE_LIMIT_WINDOW_MS = '60000';
    process.env.RATE_LIMIT_GLOBAL_LIMIT = '5';
    process.env.RATE_LIMIT_CREATE_LIMIT = '2';
    process.env.RATE_LIMIT_CONFIRM_LIMIT = '10';
    process.env.RATE_LIMIT_AUTHORIZATION_LIMIT = '10';
    process.env.RATE_LIMIT_FAILED_SIGNATURE_LIMIT = '2';
    process.env.RATE_LIMIT_BURST_RATIO = '1';
    process.env.PAYMENT_SERVICE_URL = 'http://payment-service.test';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SigningKeyResolver)
      .useValue({
        resolve: async (clientId: string, resolvedKeyId: string) => ({
          clientId,
          keyId: resolvedKeyId,
          keyObject: keyPair.publicKey,
          status: 'ACTIVE' as const,
        }),
      })
      .compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    configureHttp(app);
    await app.init();
  });

  beforeEach(() => {
    const store = app.get(RateLimitStore);

    if (!(store instanceof InMemoryRateLimitStore)) {
      throw new Error('Expected the in-memory rate limit store in tests');
    }

    store.reset();
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ paymentId: 'pay_rate' }),
    });
    originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  afterAll(async () => {
    await app.close();

    for (const key of RATE_LIMIT_ENV) {
      const value = originalEnv.get(key);

      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('limits one route without blocking another route for the same client', async () => {
    const clientId = 'biz_rate_route';
    const firstBody = createBody('route-1');
    const first = await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, firstBody, clientId))
      .send(firstBody)
      .expect(201);

    expect(first.headers['ratelimit-limit']).toBe('2');
    expect(first.headers['ratelimit-remaining']).toBe('1');

    const secondBody = createBody('route-2');

    await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, secondBody, clientId))
      .send(secondBody)
      .expect(201);

    const blockedBody = createBody('route-3');
    const blocked = await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, blockedBody, clientId))
      .send(blockedBody)
      .expect(429);

    expect(blocked.headers['retry-after']).toBe('30');
    expect(blocked.headers['ratelimit-limit']).toBe('2');
    expect(blocked.headers['ratelimit-remaining']).toBe('0');
    expect(blocked.headers['ratelimit-reset']).toBe('60');

    const confirm = confirmBody('route-1');

    await request(app.getHttpServer())
      .post(confirmPath)
      .set(headersFor(confirmPath, confirm, clientId))
      .send(confirm)
      .expect(200);
  });

  it('does not consume the nonce when a rate-limited request is rejected', async () => {
    const clientId = 'biz_rate_nonce';
    const firstBody = createBody('nonce-1');
    const secondBody = createBody('nonce-2');
    const blockedBody = createBody('nonce-3');
    const blockedNonce = 'rate-limited-nonce';
    const blockedHeaders = headersFor(
      createPath,
      blockedBody,
      clientId,
      blockedNonce,
    );

    await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, firstBody, clientId))
      .send(firstBody)
      .expect(201);
    await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, secondBody, clientId))
      .send(secondBody)
      .expect(201);
    await request(app.getHttpServer())
      .post(createPath)
      .set(blockedHeaders)
      .send(blockedBody)
      .expect(429);

    const store = app.get(RateLimitStore) as InMemoryRateLimitStore;
    store.reset();

    await request(app.getHttpServer())
      .post(createPath)
      .set(blockedHeaders)
      .send(blockedBody)
      .expect(201);
  });

  it('blocks every route when the global client limit is exhausted', async () => {
    const clientId = 'biz_rate_global';

    for (let index = 0; index < 5; index += 1) {
      const body = confirmBody(`global-${index}`);

      await request(app.getHttpServer())
        .post(confirmPath)
        .set(headersFor(confirmPath, body, clientId))
        .send(body)
        .expect(200);
    }

    const blockedBody = createBody('global-blocked');
    const blocked = await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, blockedBody, clientId))
      .send(blockedBody)
      .expect(429);

    expect(blocked.headers['ratelimit-limit']).toBe('5');

    const otherClientBody = createBody('other-client');

    await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, otherClientBody, 'biz_rate_other'))
      .send(otherClientBody)
      .expect(201);
  });

  it('applies a tighter limit to failed signature attempts', async () => {
    const clientId = 'biz_rate_failed';
    const body = createBody('failed-signature');
    const headers = headersFor(createPath, body, clientId);
    headers['x-signature'] = Buffer.alloc(64).toString('base64url');

    await request(app.getHttpServer())
      .post(createPath)
      .set(headers)
      .send(body)
      .expect(401);
    await request(app.getHttpServer())
      .post(createPath)
      .set(headers)
      .send(body)
      .expect(401);

    const blocked = await request(app.getHttpServer())
      .post(createPath)
      .set(headers)
      .send(body)
      .expect(429);

    expect(blocked.headers['retry-after']).toBe('30');
    expect(blocked.headers['ratelimit-limit']).toBe('2');

    const validBody = createBody('after-failures');

    await request(app.getHttpServer())
      .post(createPath)
      .set(headersFor(createPath, validBody, clientId))
      .send(validBody)
      .expect(201);
  });
});
