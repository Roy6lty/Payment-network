import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import {
  createTestKeyPair,
  signatureHeaders,
} from '../../../test/signing-helpers.js';
import { AppModule } from './app.module.js';
import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { configureHttp } from './configure-app.js';
import { SigningKeyResolver } from './signing-key.types.js';

const ENV_KEYS = [
  'PAYMENT_SERVICE_URL',
  'PAYMENT_SERVICE_TIMEOUT_MS',
  'CIRCUIT_FAILURE_THRESHOLD',
  'CIRCUIT_OPEN_MS',
  'CIRCUIT_OPEN_MAX_MS',
  'CIRCUIT_JITTER_RATIO',
] as const;

describe('API Gateway downstream failures', () => {
  let app: INestApplication;
  let fetchMock: ReturnType<typeof vi.fn>;
  let originalFetch: typeof globalThis.fetch;
  const originalEnv = new Map<string, string | undefined>();
  const keyPair = createTestKeyPair();
  const clientId = 'biz_failure_test';
  const keyId = 'key_failure_test';
  const path = '/v1/payment-intents';

  const bodyFor = (suffix: string) => ({
    amount: 1000,
    currency: 'NGN',
    merchantOrderId: `order-${suffix}`,
    expiresAt: '2099-01-01T00:00:00.000Z',
    idempotencyKey: `idempotency-${suffix}`,
  });

  const headersFor = (body: object, nonce?: string) =>
    signatureHeaders(keyPair.privateKey, {
      clientId,
      keyId,
      method: 'POST',
      path,
      body,
      nonce,
    });

  beforeAll(async () => {
    for (const key of ENV_KEYS) {
      originalEnv.set(key, process.env[key]);
    }

    process.env.PAYMENT_SERVICE_URL = 'http://payment-service.test';
    process.env.PAYMENT_SERVICE_TIMEOUT_MS = '50';
    process.env.CIRCUIT_FAILURE_THRESHOLD = '1';
    process.env.CIRCUIT_OPEN_MS = '80';
    process.env.CIRCUIT_OPEN_MAX_MS = '500';
    process.env.CIRCUIT_JITTER_RATIO = '0';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SigningKeyResolver)
      .useValue({
        resolve: async (resolvedClientId: string, resolvedKeyId: string) => ({
          clientId: resolvedClientId,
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
    app.get(CircuitBreakerRegistry).reset();
    fetchMock = vi.fn();
    originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  afterAll(async () => {
    await app.close();

    for (const key of ENV_KEYS) {
      const value = originalEnv.get(key);

      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('returns 504 with Retry-After when the downstream times out', async () => {
    fetchMock.mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    const body = bodyFor('timeout');

    const response = await request(app.getHttpServer())
      .post(path)
      .set(headersFor(body))
      .send(body)
      .expect(504);

    expect(response.headers['retry-after']).toBe('1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns 503 with Retry-After while the circuit is open and does not consume the nonce', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: 'downstream exploded' }),
    });
    const firstBody = bodyFor('open-first');
    const secondBody = bodyFor('open-second');
    const secondHeaders = headersFor(secondBody, 'open-second-nonce');

    await request(app.getHttpServer())
      .post(path)
      .set(headersFor(firstBody))
      .send(firstBody)
      .expect(502);

    const openResponse = await request(app.getHttpServer())
      .post(path)
      .set(secondHeaders)
      .send(secondBody)
      .expect(503);

    expect(openResponse.headers['retry-after']).toBe('1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(app.get(CircuitBreakerRegistry).getState('payment-service').status).toBe(
      'OPEN',
    );

    app.get(CircuitBreakerRegistry).reset();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ ...secondBody, paymentId: 'pay_recovered' }),
    });

    await request(app.getHttpServer())
      .post(path)
      .set(secondHeaders)
      .send(secondBody)
      .expect(201);
  });

  it('recovers automatically once the downstream is healthy again', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ message: 'downstream exploded' }),
    });
    const firstBody = bodyFor('recovery-first');

    await request(app.getHttpServer())
      .post(path)
      .set(headersFor(firstBody))
      .send(firstBody)
      .expect(502);
    expect(app.get(CircuitBreakerRegistry).getState('payment-service').status).toBe(
      'OPEN',
    );

    await new Promise((resolve) => setTimeout(resolve, 140));

    const secondBody = bodyFor('recovery-second');
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ ...secondBody, paymentId: 'pay_healthy' }),
    });

    await request(app.getHttpServer())
      .post(path)
      .set(headersFor(secondBody))
      .send(secondBody)
      .expect(201);

    expect(app.get(CircuitBreakerRegistry).getState('payment-service')).toMatchObject(
      { status: 'CLOSED', failures: 0 },
    );
  });

  it('does not retry a failed POST automatically', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: 'downstream exploded' }),
    });
    const body = bodyFor('no-retry');

    await request(app.getHttpServer())
      .post(path)
      .set(headersFor(body))
      .send(body)
      .expect(502);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
