import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './app.module.js';

async function withEnv(
  values: Record<string, string | undefined>,
  run: () => Promise<void>,
): Promise<void> {
  const original = new Map<string, string | undefined>();

  for (const [key, value] of Object.entries(values)) {
    original.set(key, process.env[key]);

    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  try {
    await run();
  } finally {
    for (const [key, value] of original) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

describe('Sandbox bank', () => {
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

  it('returns a stable approved result for repeated authorization', async () => {
    const sessionResponse = await request(app.getHttpServer())
      .post('/authorization-sessions')
      .send({
        paymentId: 'pay_sandbox-approved',
        amount: 25000,
        currency: 'NGN',
        merchantOrderId: 'order-sandbox-approved',
        expiresAt: '2099-01-01T00:00:00.000Z',
      })
      .expect(201);

    const approvalResponse = await request(app.getHttpServer())
      .post(
        `/sandbox/authorization-sessions/${sessionResponse.body.sessionId}/approve`,
      )
      .expect(200);

    const input = {
      paymentId: 'pay_sandbox-approved',
      attemptId: 'attempt_sandbox-approved',
      amount: 25000,
      currency: 'NGN',
      merchantOrderId: 'order-sandbox-approved',
      expiresAt: '2099-01-01T00:00:00.000Z',
      authorizationReference: approvalResponse.body.authorizationReference,
    };

    const first = await request(app.getHttpServer())
      .post('/authorize-payment')
      .send(input)
      .expect(200);
    const second = await request(app.getHttpServer())
      .post('/authorize-payment')
      .send({ ...input, attemptId: 'attempt_sandbox-retry' })
      .expect(200);

    expect(first.body).toMatchObject({
      status: 'APPROVED',
      amount: 25000,
      currency: 'NGN',
    });
    expect(first.body.transaction_id).toMatch(/^txn_[0-9a-f-]+$/);
    expect(first.body.bank_reference).toMatch(/^sbk_[0-9a-f-]+$/);
    expect(first.body.bank_timestamp).toEqual(expect.any(String));
    expect(second.body).toEqual(first.body);
  });

  it('returns a customer decline for a declined authorization session', async () => {
    const sessionResponse = await request(app.getHttpServer())
      .post('/authorization-sessions')
      .send({
        paymentId: 'pay_sandbox-declined',
        amount: 1000,
        currency: 'NGN',
        merchantOrderId: 'order-sandbox-declined',
        expiresAt: '2099-01-01T00:00:00.000Z',
      })
      .expect(201);

    const declineResponse = await request(app.getHttpServer())
      .post(
        `/sandbox/authorization-sessions/${sessionResponse.body.sessionId}/decline`,
      )
      .expect(200);

    const response = await request(app.getHttpServer())
      .post('/authorize-payment')
      .send({
        paymentId: 'pay_sandbox-declined',
        attemptId: 'attempt_sandbox-declined',
        amount: 1000,
        currency: 'NGN',
        merchantOrderId: 'order-sandbox-declined',
        expiresAt: '2099-01-01T00:00:00.000Z',
        authorizationReference: declineResponse.body.authorizationReference,
      })
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'DECLINED',
      reason_code: 'CUSTOMER_DECLINED',
      amount: 1000,
      currency: 'NGN',
    });
  });

  it('serves an authorization page the customer can approve', async () => {
    const sessionResponse = await request(app.getHttpServer())
      .post('/authorization-sessions')
      .send({
        paymentId: 'pay_page-approved',
        amount: 25000,
        currency: 'NGN',
        merchantOrderId: 'order-page-approved',
        expiresAt: '2099-01-01T00:00:00.000Z',
      })
      .expect(201);

    const pageResponse = await request(app.getHttpServer())
      .get(`/authorize/${sessionResponse.body.sessionId}`)
      .expect(200)
      .expect('content-type', /text\/html/);

    expect(pageResponse.text).toContain('Authorize payment');
    expect(pageResponse.text).toContain('25000 NGN');
    expect(pageResponse.text).toContain('Approve');

    const approvalResponse = await request(app.getHttpServer())
      .post(`/authorize/${sessionResponse.body.sessionId}`)
      .type('form')
      .send({ action: 'approve' })
      .expect(200);

    expect(approvalResponse.text).toContain('AUTHORIZED');
    expect(approvalResponse.text).toContain('authref_');

    const session = await request(app.getHttpServer())
      .get(`/sandbox/authorization-sessions/${sessionResponse.body.sessionId}`)
      .expect(200);

    expect(session.body.status).toBe('AUTHORIZED');
  });

  it('renders a decline result when the customer declines', async () => {
    const sessionResponse = await request(app.getHttpServer())
      .post('/authorization-sessions')
      .send({
        paymentId: 'pay_page-declined',
        amount: 1000,
        currency: 'NGN',
        merchantOrderId: 'order-page-declined',
        expiresAt: '2099-01-01T00:00:00.000Z',
      })
      .expect(201);

    const declineResponse = await request(app.getHttpServer())
      .post(`/authorize/${sessionResponse.body.sessionId}`)
      .type('form')
      .send({ action: 'decline' })
      .expect(200);

    expect(declineResponse.text).toContain('DECLINED');
    expect(declineResponse.text).toContain('CUSTOMER_DECLINED');
  });

  it('requires an OTP and accepts the issued code once', async () => {
    await withEnv(
      { SANDBOX_REQUIRE_OTP: 'true', SANDBOX_OTP: '654321' },
      async () => {
        const sessionResponse = await request(app.getHttpServer())
          .post('/authorization-sessions')
          .send({
            paymentId: 'pay_page-otp',
            amount: 5000,
            currency: 'NGN',
            merchantOrderId: 'order-page-otp',
            expiresAt: '2099-01-01T00:00:00.000Z',
          })
          .expect(201);

        const pageResponse = await request(app.getHttpServer())
          .get(`/authorize/${sessionResponse.body.sessionId}`)
          .expect(200);

        expect(pageResponse.text).toContain('One-time password');
        expect(pageResponse.text).toContain('Resend code');

        const missingOtpResponse = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve' })
          .expect(200);

        expect(missingOtpResponse.text).toContain('Invalid OTP');

        const wrongOtpResponse = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '000000' })
          .expect(200);

        expect(wrongOtpResponse.text).toContain('Invalid OTP');

        const approvalResponse = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '654321' })
          .expect(200);

        expect(approvalResponse.text).toContain('AUTHORIZED');

        const reuseResponse = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '654321' })
          .expect(200);

        expect(reuseResponse.text).toContain('already been used');
      },
    );
  });

  it('locks the session after too many incorrect OTP attempts', async () => {
    await withEnv(
      {
        SANDBOX_REQUIRE_OTP: 'true',
        SANDBOX_OTP: '111111',
        SANDBOX_OTP_MAX_ATTEMPTS: '2',
      },
      async () => {
        const sessionResponse = await request(app.getHttpServer())
          .post('/authorization-sessions')
          .send({
            paymentId: 'pay_page-otp-lock',
            amount: 5000,
            currency: 'NGN',
            merchantOrderId: 'order-page-otp-lock',
            expiresAt: '2099-01-01T00:00:00.000Z',
          })
          .expect(201);

        await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '000000' })
          .expect(200);

        const lockedResponse = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '000000' })
          .expect(200);

        expect(lockedResponse.text).toContain('Too many incorrect OTP attempts');

        const correctAfterLock = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '111111' })
          .expect(200);

        expect(correctAfterLock.text).toContain(
          'Too many incorrect OTP attempts',
        );
      },
    );
  });

  it('expires an OTP after its TTL', async () => {
    await withEnv(
      {
        SANDBOX_REQUIRE_OTP: 'true',
        SANDBOX_OTP: '222222',
        SANDBOX_OTP_TTL_MS: '0',
      },
      async () => {
        const sessionResponse = await request(app.getHttpServer())
          .post('/authorization-sessions')
          .send({
            paymentId: 'pay_page-otp-expired',
            amount: 5000,
            currency: 'NGN',
            merchantOrderId: 'order-page-otp-expired',
            expiresAt: '2099-01-01T00:00:00.000Z',
          })
          .expect(201);

        const response = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '222222' })
          .expect(200);

        expect(response.text).toContain('expired');
      },
    );
  });

  it('resends a fresh OTP', async () => {
    await withEnv(
      { SANDBOX_REQUIRE_OTP: 'true', SANDBOX_OTP: '333333' },
      async () => {
        const sessionResponse = await request(app.getHttpServer())
          .post('/authorization-sessions')
          .send({
            paymentId: 'pay_page-otp-resend',
            amount: 5000,
            currency: 'NGN',
            merchantOrderId: 'order-page-otp-resend',
            expiresAt: '2099-01-01T00:00:00.000Z',
          })
          .expect(201);

        const resendResponse = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'resend' })
          .expect(200);

        expect(resendResponse.text).toContain('A new one-time password');

        const approvalResponse = await request(app.getHttpServer())
          .post(`/authorize/${sessionResponse.body.sessionId}`)
          .type('form')
          .send({ action: 'approve', otp: '333333' })
          .expect(200);

        expect(approvalResponse.text).toContain('AUTHORIZED');
      },
    );
  });
});
