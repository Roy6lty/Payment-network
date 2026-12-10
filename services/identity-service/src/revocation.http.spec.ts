import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestKeyPair } from '../../../test/signing-helpers.js';
import { AppModule } from './app.module.js';
import { SigningKeyEventPublisher } from './signing-key-event.publisher.js';
import { SigningKeyStore } from './signing-key.store.js';
import type { SigningKeyRecord } from './signing-key.types.js';

describe('Identity service signing-key revocation', () => {
  let app: INestApplication;
  let store: SigningKeyStore;
  let publishRevoked: ReturnType<typeof vi.fn>;
  let originalAdminToken: string | undefined;
  let originalSigningKeys: string | undefined;

  const keyPair = createTestKeyPair();
  const record: SigningKeyRecord = {
    clientId: 'biz_revocation_http',
    keyId: 'key_revocation_http',
    algorithm: 'Ed25519',
    publicKey: keyPair.publicKeyDerBase64,
    status: 'ACTIVE',
  };
  const path = `/signing-keys/${record.clientId}/${record.keyId}/revoke`;

  beforeAll(async () => {
    originalAdminToken = process.env.IDENTITY_ADMIN_TOKEN;
    originalSigningKeys = process.env.IDENTITY_SIGNING_KEYS;
    process.env.IDENTITY_ADMIN_TOKEN = 'test-admin';
    delete process.env.IDENTITY_SIGNING_KEYS;

    let moduleFixture: Awaited<ReturnType<typeof createModule>>;

    try {
      moduleFixture = await createModule();
    } finally {
      if (originalSigningKeys === undefined) {
        delete process.env.IDENTITY_SIGNING_KEYS;
      } else {
        process.env.IDENTITY_SIGNING_KEYS = originalSigningKeys;
      }
    }

    store = moduleFixture.get(SigningKeyStore);
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  function createModule() {
    publishRevoked = vi.fn().mockResolvedValue(true);

    return Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SigningKeyEventPublisher)
      .useValue({ publishRevoked })
      .compile();
  }

  beforeEach(() => {
    process.env.IDENTITY_ADMIN_TOKEN = 'test-admin';
    publishRevoked.mockClear();
    store.put({ ...record, status: 'ACTIVE' });
  });

  afterAll(async () => {
    await app.close();

    if (originalAdminToken === undefined) {
      delete process.env.IDENTITY_ADMIN_TOKEN;
    } else {
      process.env.IDENTITY_ADMIN_TOKEN = originalAdminToken;
    }
  });

  it('revokes a key and publishes an invalidation event', async () => {
    const response = await request(app.getHttpServer())
      .post(path)
      .set('authorization', 'Bearer test-admin')
      .expect(200);

    expect(response.body).toEqual({ ...record, status: 'REVOKED' });
    expect(publishRevoked).toHaveBeenCalledWith({
      ...record,
      status: 'REVOKED',
    });

    const fetched = await request(app.getHttpServer())
      .get(`/signing-keys/${record.clientId}/${record.keyId}`)
      .expect(200);

    expect(fetched.body.status).toBe('REVOKED');
  });

  it('rejects missing admin credentials', async () => {
    await request(app.getHttpServer()).post(path).expect(401);

    expect(publishRevoked).not.toHaveBeenCalled();
  });

  it('rejects incorrect admin credentials', async () => {
    await request(app.getHttpServer())
      .post(path)
      .set('authorization', 'Bearer wrong')
      .expect(401);

    expect(publishRevoked).not.toHaveBeenCalled();
  });

  it('hides the endpoint when no admin token is configured', async () => {
    delete process.env.IDENTITY_ADMIN_TOKEN;

    await request(app.getHttpServer())
      .post(path)
      .set('authorization', 'Bearer test-admin')
      .expect(404);

    expect(publishRevoked).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown key', async () => {
    await request(app.getHttpServer())
      .post('/signing-keys/biz_missing/key_missing/revoke')
      .set('authorization', 'Bearer test-admin')
      .expect(404);

    expect(publishRevoked).not.toHaveBeenCalled();
  });
});
