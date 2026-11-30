import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './app.module.js';

describe('Payment service payment intents', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a payment intent without debiting an account', async () => {
    const response = await request(app.getHttpServer())
      .post('/payment-intents')
      .send({
        amount: 25000,
        currency: 'ngn',
        merchantOrderId: 'order-123',
        expiresAt: '2099-01-01T00:00:00.000Z',
        idempotencyKey: 'merchant-request-123',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      status: 'CREATED',
      amount: 25000,
      currency: 'NGN',
      merchantOrderId: 'order-123',
      expiresAt: '2099-01-01T00:00:00.000Z',
      idempotencyKey: 'merchant-request-123',
    });
    expect(response.body.paymentId).toMatch(/^pay_[0-9a-f-]+$/);
  });

  it('returns the original intent for a repeated idempotency key', async () => {
    const input = {
      amount: 1000,
      currency: 'NGN',
      merchantOrderId: 'order-idempotent',
      expiresAt: '2099-01-01T00:00:00.000Z',
      idempotencyKey: 'merchant-request-idempotent',
    };

    const first = await request(app.getHttpServer())
      .post('/payment-intents')
      .send(input)
      .expect(201);
    const second = await request(app.getHttpServer())
      .post('/payment-intents')
      .send(input)
      .expect(201);

    expect(second.body).toEqual(first.body);
  });

  it('starts an authorization session through the bank adapter', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/payment-intents')
      .send({
        amount: 7500,
        currency: 'NGN',
        merchantOrderId: 'order-authorization-session',
        expiresAt: '2099-01-01T00:00:00.000Z',
        idempotencyKey: 'merchant-request-authorization-session',
      })
      .expect(201);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        sessionId: 'auth_11111111-1111-4111-8111-111111111111',
        paymentId: createResponse.body.paymentId,
        status: 'PENDING',
        authorizationUrl: 'http://bank.test/authorization/auth_111',
        expiresAt: '2099-01-01T00:00:00.000Z',
      }),
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const response = await request(app.getHttpServer())
        .post(
          `/payment-intents/${createResponse.body.paymentId}/authorization-session`,
        )
        .set('X-Request-Id', '33333333-3333-4333-8333-333333333333')
        .set('X-Correlation-Id', '44444444-4444-4444-8444-444444444444')
        .expect(201);

      expect(response.body).toMatchObject({
        paymentId: createResponse.body.paymentId,
        status: 'PENDING',
        authorizationUrl: 'http://bank.test/authorization/auth_111',
      });
      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3004/authorization-sessions',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'x-request-id': '33333333-3333-4333-8333-333333333333',
            'x-correlation-id': '44444444-4444-4444-8444-444444444444',
          }),
        }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('confirms an intent through the bank adapter and stores the attempt result', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/payment-intents')
      .send({
        amount: 5000,
        currency: 'NGN',
        merchantOrderId: 'order-confirm',
        expiresAt: '2099-01-01T00:00:00.000Z',
        idempotencyKey: 'merchant-request-confirm',
      })
      .expect(201);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        outcome: 'APPROVED',
        transactionId: 'txn-bank-123',
        bankReference: 'bank-reference-123',
        amount: 5000,
        currency: 'NGN',
        bankTimestamp: '2099-01-01T00:00:00.000Z',
      }),
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      const response = await request(app.getHttpServer())
        .post(`/payment-intents/${createResponse.body.paymentId}/confirm`)
        .set('X-Request-Id', '33333333-3333-4333-8333-333333333333')
        .set('X-Correlation-Id', '44444444-4444-4444-8444-444444444444')
        .send({ authorizationReference: 'authorization-reference-123' })
        .expect(200);

      expect(response.body).toMatchObject({
        paymentId: createResponse.body.paymentId,
        status: 'APPROVED',
        attemptId: expect.stringMatching(/^attempt_[0-9a-f-]+$/),
        authorizationReference: 'authorization-reference-123',
        transactionId: 'txn-bank-123',
        bankReference: 'bank-reference-123',
        bankTimestamp: '2099-01-01T00:00:00.000Z',
      });
      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3004/authorize-payment',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'x-request-id': '33333333-3333-4333-8333-333333333333',
            'x-correlation-id': '44444444-4444-4444-8444-444444444444',
          }),
        }),
      );

      const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(options.body as string)).toMatchObject({
        paymentId: createResponse.body.paymentId,
        amount: 5000,
        currency: 'NGN',
        authorizationReference: 'authorization-reference-123',
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
