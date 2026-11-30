import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './app.module.js';
import { AppModule as SandboxBankAppModule } from '../../sandbox-bank/src/app.module.js';

describe('Bank adapter authorization sessions', () => {
  let app: INestApplication;
  let sandboxBankApp: INestApplication;

  beforeAll(async () => {
    const sandboxBankModule: TestingModule = await Test.createTestingModule({
      imports: [SandboxBankAppModule],
    }).compile();

    sandboxBankApp = sandboxBankModule.createNestApplication();
    await sandboxBankApp.listen(0);
    process.env.SANDBOX_BANK_URL = await sandboxBankApp.getUrl();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await sandboxBankApp.close();
    delete process.env.SANDBOX_BANK_URL;
  });

  it('creates a sandbox authorization session', async () => {
    const response = await request(app.getHttpServer())
      .post('/authorization-sessions')
      .send({
        paymentId: 'pay_session-test',
        amount: 25000,
        currency: 'NGN',
        merchantOrderId: 'order-session-test',
        expiresAt: '2099-01-01T00:00:00.000Z',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      paymentId: 'pay_session-test',
      status: 'PENDING',
      expiresAt: '2099-01-01T00:00:00.000Z',
    });
    expect(response.body.sessionId).toMatch(/^auth_[0-9a-f-]+$/);
    expect(response.body.authorizationUrl).toContain(
      `/authorize/${response.body.sessionId}`,
    );

    const sessionResponse = await request(app.getHttpServer())
      .get(`/sandbox/authorization-sessions/${response.body.sessionId}`)
      .expect(200);

    expect(sessionResponse.body).toEqual(response.body);

    const approvalResponse = await request(app.getHttpServer())
      .post(
        `/sandbox/authorization-sessions/${response.body.sessionId}/approve`,
      )
      .expect(200);

    expect(approvalResponse.body).toMatchObject({
      paymentId: 'pay_session-test',
      status: 'AUTHORIZED',
    });
    expect(approvalResponse.body.authorizationReference).toMatch(
      /^authref_[0-9a-f-]+$/,
    );

    const authorizationReference =
      approvalResponse.body.authorizationReference;
    const authorizationResponse = await request(app.getHttpServer())
      .post('/authorize-payment')
      .send({
        paymentId: 'pay_session-test',
        attemptId: 'attempt_session-test',
        amount: 25000,
        currency: 'NGN',
        merchantOrderId: 'order-session-test',
        expiresAt: '2099-01-01T00:00:00.000Z',
        authorizationReference,
      })
      .expect(200);

    expect(authorizationResponse.body).toMatchObject({
      outcome: 'APPROVED',
    });
    expect(authorizationResponse.body.bankReference).toMatch(/^sbk_[0-9a-f-]+$/);

    const repeatedAuthorizationResponse = await request(app.getHttpServer())
      .post('/authorize-payment')
      .send({
        paymentId: 'pay_session-test',
        attemptId: 'attempt_session-retry',
        amount: 25000,
        currency: 'NGN',
        merchantOrderId: 'order-session-test',
        expiresAt: '2099-01-01T00:00:00.000Z',
        authorizationReference,
      })
      .expect(200);

    expect(repeatedAuthorizationResponse.body).toEqual(
      authorizationResponse.body,
    );
  });

  it('returns a decline when the sandbox customer rejects authorization', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/authorization-sessions')
      .send({
        paymentId: 'pay_session-declined',
        amount: 1000,
        currency: 'NGN',
        merchantOrderId: 'order-session-declined',
        expiresAt: '2099-01-01T00:00:00.000Z',
      })
      .expect(201);

    const declineResponse = await request(app.getHttpServer())
      .post(
        `/sandbox/authorization-sessions/${createResponse.body.sessionId}/decline`,
      )
      .expect(200);

    const response = await request(app.getHttpServer())
      .post('/authorize-payment')
      .send({
        paymentId: 'pay_session-declined',
        attemptId: 'attempt_session-declined',
        amount: 1000,
        currency: 'NGN',
        merchantOrderId: 'order-session-declined',
        expiresAt: '2099-01-01T00:00:00.000Z',
        authorizationReference: declineResponse.body.authorizationReference,
      })
      .expect(200);

    expect(response.body).toMatchObject({
      outcome: 'DECLINED',
      declineCode: 'CUSTOMER_DECLINED',
      amount: 1000,
      currency: 'NGN',
    });
  });

  it('rejects an unregistered bank category', async () => {
    await request(app.getHttpServer())
      .post('/authorization-sessions')
      .send({
        paymentId: 'pay_unknown-category',
        amount: 1000,
        currency: 'NGN',
        merchantOrderId: 'order-unknown-category',
        expiresAt: '2099-01-01T00:00:00.000Z',
        bankCategory: 'UNREGISTERED_BANK',
      })
      .expect(400);
  });
});
