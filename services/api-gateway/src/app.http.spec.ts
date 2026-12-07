import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestKeyPair,
  signatureHeaders,
} from '../../../test/signing-helpers.js';
import { AppModule } from './app.module.js';
import { configureHttp } from './configure-app.js';
import { SigningKeyResolver } from './signing-key.types.js';

describe('API Gateway request context', () => {
  let app: INestApplication;
  const originalPaymentServiceUrl = process.env.PAYMENT_SERVICE_URL;
  const keyPair = createTestKeyPair();
  const clientId = 'biz_gateway_test';
  const keyId = 'key_gateway_test';

  const headersFor = (
    method: string,
    path: string,
    body?: unknown,
  ): Record<string, string> =>
    signatureHeaders(keyPair.privateKey, {
      clientId,
      keyId,
      method,
      path,
      body,
    });

  const validCreateBody = {
    amount: 1000,
    currency: 'NGN',
    merchantOrderId: 'order-validation',
    expiresAt: '2099-01-01T00:00:00.000Z',
    idempotencyKey: 'validation-1',
  };

  const expectRejected = async (body: unknown, status = 400) => {
    const fetchMock = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      await request(app.getHttpServer())
        .post('/v1/payment-intents')
        .set(headersFor('POST', '/v1/payment-intents', body))
        .send(body as object)
        .expect(status);

      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  };

  beforeAll(async () => {
    process.env.PAYMENT_SERVICE_URL = 'http://payment-service.test';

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

  afterAll(async () => {
    await app.close();

    if (originalPaymentServiceUrl === undefined) {
      delete process.env.PAYMENT_SERVICE_URL;
    } else {
      process.env.PAYMENT_SERVICE_URL = originalPaymentServiceUrl;
    }
  });

  it('generates request and correlation IDs when they are absent', async () => {
    const response = await request(app.getHttpServer()).get('/health').expect(200);

    expect(response.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(response.headers['x-correlation-id']).toBe(
      response.headers['x-request-id'],
    );
  });

  it('propagates valid incoming request and correlation IDs', async () => {
    const requestId = '11111111-1111-4111-8111-111111111111';
    const correlationId = '22222222-2222-4222-8222-222222222222';

    const response = await request(app.getHttpServer())
      .get('/health')
      .set('X-Request-Id', requestId)
      .set('X-Correlation-Id', correlationId)
      .expect(200);

    expect(response.headers['x-request-id']).toBe(requestId);
    expect(response.headers['x-correlation-id']).toBe(correlationId);
  });

  it('creates a payment intent through the payment service', async () => {
    const paymentIntent = {
      paymentId: 'pay_11111111-1111-4111-8111-111111111111',
      status: 'CREATED',
      amount: 25000,
      currency: 'NGN',
      merchantOrderId: 'order-123',
      expiresAt: '2099-01-01T00:00:00.000Z',
      idempotencyKey: 'merchant-request-123',
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => paymentIntent,
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const body = {
        amount: 25000,
        currency: 'NGN',
        merchantOrderId: 'order-123',
        expiresAt: '2099-01-01T00:00:00.000Z',
        idempotencyKey: 'merchant-request-123',
      };
      const response = await request(app.getHttpServer())
        .post('/v1/payment-intents')
        .set(headersFor('POST', '/v1/payment-intents', body))
        .set('X-Request-Id', '33333333-3333-4333-8333-333333333333')
        .set('X-Correlation-Id', '44444444-4444-4444-8444-444444444444')
        .send(body)
        .expect(201);

      expect(response.body).toEqual(paymentIntent);
      expect(fetchMock).toHaveBeenCalledWith(
        'http://payment-service.test/payment-intents',
        expect.objectContaining({
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-request-id': '33333333-3333-4333-8333-333333333333',
            'x-correlation-id': '44444444-4444-4444-8444-444444444444',
            'x-participant-id': 'biz_gateway_test',
            'x-participant-key-id': 'key_gateway_test',
          },
        }),
      );
      expect(response.headers['x-request-id']).toBe(
        '33333333-3333-4333-8333-333333333333',
      );
      expect(response.headers['x-correlation-id']).toBe(
        '44444444-4444-4444-8444-444444444444',
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('forwards the verified participant and ignores spoofed participant headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ paymentId: 'pay_spoof', status: 'CREATED' }),
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const body = {
        amount: 1000,
        currency: 'NGN',
        merchantOrderId: 'order-spoof',
        expiresAt: '2099-01-01T00:00:00.000Z',
        idempotencyKey: 'spoof-1',
      };
      await request(app.getHttpServer())
        .post('/v1/payment-intents')
        .set(headersFor('POST', '/v1/payment-intents', body))
        .set('x-participant-id', 'attacker')
        .set('x-participant-key-id', 'attacker-key')
        .send(body)
        .expect(201);

      expect(fetchMock).toHaveBeenCalledWith(
        'http://payment-service.test/payment-intents',
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-participant-id': 'biz_gateway_test',
            'x-participant-key-id': 'key_gateway_test',
          }),
        }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('rejects unsigned requests before calling the payment service', async () => {
    const fetchMock = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      await request(app.getHttpServer())
        .post('/v1/payment-intents')
        .send({ amount: 1000 })
        .expect(401);

      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('rejects unknown fields', async () => {
    await expectRejected({ ...validCreateBody, unexpected: 'nope' });
  });

  it('rejects a non-positive amount', async () => {
    await expectRejected({ ...validCreateBody, amount: 0 });
  });

  it('rejects a non-integer amount', async () => {
    await expectRejected({ ...validCreateBody, amount: 10.5 });
  });

  it('rejects an invalid currency', async () => {
    await expectRejected({ ...validCreateBody, currency: 'NG' });
  });

  it('rejects a past expiry', async () => {
    await expectRejected({
      ...validCreateBody,
      expiresAt: '2000-01-01T00:00:00.000Z',
    });
  });

  it('rejects an over-length merchant order id', async () => {
    await expectRejected({
      ...validCreateBody,
      merchantOrderId: 'x'.repeat(65),
    });
  });

  it('rejects an over-length idempotency key', async () => {
    await expectRejected({
      ...validCreateBody,
      idempotencyKey: 'x'.repeat(129),
    });
  });

  it('rejects a body above the size limit', async () => {
    await expectRejected(
      { ...validCreateBody, merchantOrderId: 'x'.repeat(20_000) },
      413,
    );
  });

  it('confirms a payment intent through the payment service', async () => {
    const paymentIntent = {
      paymentId: 'pay_11111111-1111-4111-8111-111111111111',
      status: 'APPROVED',
      amount: 25000,
      currency: 'NGN',
      merchantOrderId: 'order-123',
      expiresAt: '2099-01-01T00:00:00.000Z',
      idempotencyKey: 'merchant-request-123',
      attemptId: 'attempt_11111111-1111-4111-8111-111111111111',
      authorizationReference: 'auth-ref-123',
      bankReference: 'bank-ref-123',
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => paymentIntent,
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const path =
        '/v1/payment-intents/pay_11111111-1111-4111-8111-111111111111/confirm';
      const body = { authorizationReference: 'auth-ref-123' };
      const response = await request(app.getHttpServer())
        .post(path)
        .set(headersFor('POST', path, body))
        .set('X-Request-Id', '33333333-3333-4333-8333-333333333333')
        .set('X-Correlation-Id', '44444444-4444-4444-8444-444444444444')
        .send(body)
        .expect(200);

      expect(response.body).toEqual(paymentIntent);
      expect(fetchMock).toHaveBeenCalledWith(
        'http://payment-service.test/payment-intents/pay_11111111-1111-4111-8111-111111111111/confirm',
        expect.objectContaining({
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-request-id': '33333333-3333-4333-8333-333333333333',
            'x-correlation-id': '44444444-4444-4444-8444-444444444444',
            'x-participant-id': 'biz_gateway_test',
            'x-participant-key-id': 'key_gateway_test',
          },
        }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('starts an authorization session through the payment service', async () => {
    const authorizationSession = {
      sessionId: 'auth_11111111-1111-4111-8111-111111111111',
      paymentId: 'pay_11111111-1111-4111-8111-111111111111',
      status: 'PENDING',
      authorizationUrl:
        'http://bank.test/sandbox/authorization-sessions/auth_11111111-1111-4111-8111-111111111111',
      expiresAt: '2099-01-01T00:00:00.000Z',
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => authorizationSession,
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const path =
        '/v1/payment-intents/pay_11111111-1111-4111-8111-111111111111/authorization-session';
      const response = await request(app.getHttpServer())
        .post(path)
        .set(headersFor('POST', path))
        .set('X-Request-Id', '33333333-3333-4333-8333-333333333333')
        .set('X-Correlation-Id', '44444444-4444-4444-8444-444444444444')
        .expect(201);

      expect(response.body).toEqual(authorizationSession);
      expect(fetchMock).toHaveBeenCalledWith(
        'http://payment-service.test/payment-intents/pay_11111111-1111-4111-8111-111111111111/authorization-session',
        expect.objectContaining({
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-request-id': '33333333-3333-4333-8333-333333333333',
            'x-correlation-id': '44444444-4444-4444-8444-444444444444',
            'x-participant-id': 'biz_gateway_test',
            'x-participant-key-id': 'key_gateway_test',
          },
        }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
