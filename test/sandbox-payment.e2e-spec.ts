import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule as ApiGatewayAppModule } from '../services/api-gateway/src/app.module.js';
import { configureHttp } from '../services/api-gateway/src/configure-app.js';
import { AppModule as BankIntegrationServiceAppModule } from '../services/bank-integration-service/src/app.module.js';
import { AppModule as IdentityServiceAppModule } from '../services/identity-service/src/app.module.js';
import { AppModule as PaymentServiceAppModule } from '../services/payment-service/src/app.module.js';
import { AppModule as SandboxBankAppModule } from '../services/sandbox-bank/src/app.module.js';
import { createTestKeyPair, signatureHeaders } from './signing-helpers.js';

async function createApp(
  module: TestingModule,
  options: { rawBody?: boolean } = {},
  configure?: (app: INestApplication) => void,
): Promise<INestApplication> {
  const app = module.createNestApplication(options);
  configure?.(app);
  await app.init();
  return app;
}

async function listen(app: INestApplication): Promise<string> {
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();

  if (!address || typeof address === 'string') {
    throw new Error('The sandbox service did not expose a TCP address');
  }

  return `http://127.0.0.1:${address.port}`;
}

describe('sandbox payment flow', () => {
  let apiGatewayApp: INestApplication;
  let identityServiceApp: INestApplication;
  let paymentServiceApp: INestApplication;
  let bankIntegrationServiceApp: INestApplication;
  let sandboxBankApp: INestApplication;
  const keyPair = createTestKeyPair();
  const clientId = 'biz_sandbox_e2e';
  const keyId = 'key_sandbox_e2e';
  const signedHeaders = (method: string, path: string, body?: unknown) =>
    signatureHeaders(keyPair.privateKey, {
      clientId,
      keyId,
      method,
      path,
      body,
    });
  const originalEnvironment = {
    sandboxBankUrl: process.env.SANDBOX_BANK_URL,
    bankIntegrationServiceUrl: process.env.BANK_INTEGRATION_SERVICE_URL,
    paymentServiceUrl: process.env.PAYMENT_SERVICE_URL,
    identityServiceUrl: process.env.IDENTITY_SERVICE_URL,
    identitySigningKeys: process.env.IDENTITY_SIGNING_KEYS,
    publicUrl: process.env.PUBLIC_URL,
    networkCallbackUrl: process.env.NETWORK_CALLBACK_URL,
  };

  beforeAll(async () => {
    process.env.IDENTITY_SIGNING_KEYS = JSON.stringify([
      {
        clientId,
        keyId,
        algorithm: 'Ed25519',
        publicKey: keyPair.publicKeyDerBase64,
        status: 'ACTIVE',
      },
    ]);
    const identityServiceModule = await Test.createTestingModule({
      imports: [IdentityServiceAppModule],
    }).compile();
    identityServiceApp = await createApp(identityServiceModule);
    process.env.IDENTITY_SERVICE_URL = await listen(identityServiceApp);

    const sandboxBankModule = await Test.createTestingModule({
      imports: [SandboxBankAppModule],
    }).compile();
    sandboxBankApp = await createApp(sandboxBankModule);
    const sandboxBankUrl = await listen(sandboxBankApp);
    process.env.SANDBOX_BANK_URL = sandboxBankUrl;
    process.env.PUBLIC_URL = sandboxBankUrl;

    const bankIntegrationServiceModule = await Test.createTestingModule({
      imports: [BankIntegrationServiceAppModule],
    }).compile();
    bankIntegrationServiceApp = await createApp(bankIntegrationServiceModule);
    const bankIntegrationServiceUrl = await listen(bankIntegrationServiceApp);
    process.env.BANK_INTEGRATION_SERVICE_URL = bankIntegrationServiceUrl;

    const paymentServiceModule = await Test.createTestingModule({
      imports: [PaymentServiceAppModule],
    }).compile();
    paymentServiceApp = await createApp(paymentServiceModule);
    process.env.PAYMENT_SERVICE_URL = await listen(paymentServiceApp);

    process.env.NETWORK_CALLBACK_URL = `${bankIntegrationServiceUrl}/authorization-callbacks`;

    const apiGatewayModule = await Test.createTestingModule({
      imports: [ApiGatewayAppModule],
    }).compile();
    apiGatewayApp = await createApp(
      apiGatewayModule,
      { rawBody: true },
      configureHttp,
    );
  });

  afterAll(async () => {
    await apiGatewayApp.close();
    await identityServiceApp.close();
    await paymentServiceApp.close();
    await bankIntegrationServiceApp.close();
    await sandboxBankApp.close();

    if (originalEnvironment.sandboxBankUrl === undefined) {
      delete process.env.SANDBOX_BANK_URL;
    } else {
      process.env.SANDBOX_BANK_URL = originalEnvironment.sandboxBankUrl;
    }
    if (originalEnvironment.bankIntegrationServiceUrl === undefined) {
      delete process.env.BANK_INTEGRATION_SERVICE_URL;
    } else {
      process.env.BANK_INTEGRATION_SERVICE_URL =
        originalEnvironment.bankIntegrationServiceUrl;
    }
    if (originalEnvironment.paymentServiceUrl === undefined) {
      delete process.env.PAYMENT_SERVICE_URL;
    } else {
      process.env.PAYMENT_SERVICE_URL = originalEnvironment.paymentServiceUrl;
    }
    if (originalEnvironment.identityServiceUrl === undefined) {
      delete process.env.IDENTITY_SERVICE_URL;
    } else {
      process.env.IDENTITY_SERVICE_URL =
        originalEnvironment.identityServiceUrl;
    }
    if (originalEnvironment.identitySigningKeys === undefined) {
      delete process.env.IDENTITY_SIGNING_KEYS;
    } else {
      process.env.IDENTITY_SIGNING_KEYS =
        originalEnvironment.identitySigningKeys;
    }
    if (originalEnvironment.publicUrl === undefined) {
      delete process.env.PUBLIC_URL;
    } else {
      process.env.PUBLIC_URL = originalEnvironment.publicUrl;
    }
    if (originalEnvironment.networkCallbackUrl === undefined) {
      delete process.env.NETWORK_CALLBACK_URL;
    } else {
      process.env.NETWORK_CALLBACK_URL = originalEnvironment.networkCallbackUrl;
    }
  });

  it('routes an approved payment through the categorized sandbox adapter', async () => {
    const createBody = {
      amount: 25000,
      currency: 'NGN',
      merchantOrderId: 'order-sandbox-approved',
      expiresAt: '2099-01-01T00:00:00.000Z',
      idempotencyKey: 'sandbox-approved-1',
      bankCategory: 'sandbox',
    };
    const createResponse = await request(apiGatewayApp.getHttpServer())
      .post('/v1/payment-intents')
      .set(signedHeaders('POST', '/v1/payment-intents', createBody))
      .send(createBody)
      .expect(201);

    expect(createResponse.body.bankCategory).toBe('SANDBOX');

    const sessionPath = `/v1/payment-intents/${createResponse.body.paymentId}/authorization-session`;
    const sessionResponse = await request(apiGatewayApp.getHttpServer())
      .post(sessionPath)
      .set(signedHeaders('POST', sessionPath))
      .expect(201);

    const approvedSession = await request(sandboxBankApp.getHttpServer())
      .post(
        `/sandbox/authorization-sessions/${sessionResponse.body.sessionId}/approve`,
      )
      .expect(200);

    const confirmPath = `/v1/payment-intents/${createResponse.body.paymentId}/confirm`;
    const confirmBody = {
      authorizationReference: approvedSession.body.authorizationReference,
    };
    const approvedResponse = await request(apiGatewayApp.getHttpServer())
      .post(confirmPath)
      .set(signedHeaders('POST', confirmPath, confirmBody))
      .send(confirmBody)
      .expect(200);

    expect(approvedResponse.body).toMatchObject({
      paymentId: createResponse.body.paymentId,
      bankCategory: 'SANDBOX',
      status: 'APPROVED',
      amount: 25000,
      currency: 'NGN',
    });
    expect(approvedResponse.body.transactionId).toMatch(/^txn_[0-9a-f-]+$/);
    expect(approvedResponse.body.bankReference).toMatch(/^sbk_[0-9a-f-]+$/);
    expect(approvedResponse.body.bankTimestamp).toEqual(expect.any(String));

    const repeatedResponse = await request(apiGatewayApp.getHttpServer())
      .post(confirmPath)
      .set(signedHeaders('POST', confirmPath, confirmBody))
      .send(confirmBody)
      .expect(200);

    expect(repeatedResponse.body).toEqual(approvedResponse.body);
  });

  it('stores the authorization reference delivered by the bank callback', async () => {
    const createBody = {
      amount: 4000,
      currency: 'NGN',
      merchantOrderId: 'order-bank-callback',
      expiresAt: '2099-01-01T00:00:00.000Z',
      idempotencyKey: 'sandbox-bank-callback-1',
      bankCategory: 'SANDBOX',
    };
    const createResponse = await request(apiGatewayApp.getHttpServer())
      .post('/v1/payment-intents')
      .set(signedHeaders('POST', '/v1/payment-intents', createBody))
      .send(createBody)
      .expect(201);

    const sessionPath = `/v1/payment-intents/${createResponse.body.paymentId}/authorization-session`;
    const sessionResponse = await request(apiGatewayApp.getHttpServer())
      .post(sessionPath)
      .set(signedHeaders('POST', sessionPath))
      .expect(201);

    const approvedSession = await request(sandboxBankApp.getHttpServer())
      .post(
        `/sandbox/authorization-sessions/${sessionResponse.body.sessionId}/approve`,
      )
      .expect(200);

    const confirmPath = `/v1/payment-intents/${createResponse.body.paymentId}/confirm`;
    const wrongBody = {
      authorizationReference: 'authref_not_delivered_by_the_bank',
    };
    await request(apiGatewayApp.getHttpServer())
      .post(confirmPath)
      .set(signedHeaders('POST', confirmPath, wrongBody))
      .send(wrongBody)
      .expect(409);

    const confirmBody = {
      authorizationReference: approvedSession.body.authorizationReference,
    };
    const confirmedResponse = await request(apiGatewayApp.getHttpServer())
      .post(confirmPath)
      .set(signedHeaders('POST', confirmPath, confirmBody))
      .send(confirmBody)
      .expect(200);

    expect(confirmedResponse.body).toMatchObject({
      status: 'APPROVED',
      amount: 4000,
      currency: 'NGN',
    });
  });

  it('returns a normalized decline from the categorized sandbox adapter', async () => {
    const createBody = {
      amount: 1000,
      currency: 'NGN',
      merchantOrderId: 'order-sandbox-declined',
      expiresAt: '2099-01-01T00:00:00.000Z',
      idempotencyKey: 'sandbox-declined-1',
      bankCategory: 'SANDBOX',
    };
    const createResponse = await request(apiGatewayApp.getHttpServer())
      .post('/v1/payment-intents')
      .set(signedHeaders('POST', '/v1/payment-intents', createBody))
      .send(createBody)
      .expect(201);

    const sessionPath = `/v1/payment-intents/${createResponse.body.paymentId}/authorization-session`;
    const sessionResponse = await request(apiGatewayApp.getHttpServer())
      .post(sessionPath)
      .set(signedHeaders('POST', sessionPath))
      .expect(201);

    const declinedSession = await request(sandboxBankApp.getHttpServer())
      .post(
        `/sandbox/authorization-sessions/${sessionResponse.body.sessionId}/decline`,
      )
      .expect(200);

    const confirmPath = `/v1/payment-intents/${createResponse.body.paymentId}/confirm`;
    const confirmBody = {
      authorizationReference: declinedSession.body.authorizationReference,
    };
    const response = await request(apiGatewayApp.getHttpServer())
      .post(confirmPath)
      .set(signedHeaders('POST', confirmPath, confirmBody))
      .send(confirmBody)
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'DECLINED',
      bankCategory: 'SANDBOX',
      declineCode: 'CUSTOMER_DECLINED',
      amount: 1000,
      currency: 'NGN',
    });
  });
});
