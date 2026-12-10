import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestKeyPair } from '../../../test/signing-helpers.js';
import { AppModule } from './app.module.js';
import { SigningKeyStore } from './signing-key.store.js';
import type { SigningKeyRecord } from './signing-key.types.js';

describe('Identity service signing keys', () => {
  let app: INestApplication;
  const keyPair = createTestKeyPair();
  const record: SigningKeyRecord = {
    clientId: 'biz_identity_test',
    keyId: 'key_identity_test',
    algorithm: 'Ed25519',
    publicKey: keyPair.publicKeyDerBase64,
    status: 'ACTIVE',
  };

  beforeAll(async () => {
    const originalKeys = process.env.IDENTITY_SIGNING_KEYS;
    delete process.env.IDENTITY_SIGNING_KEYS;

    let moduleFixture: TestingModule;

    try {
      moduleFixture = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
    } finally {
      if (originalKeys === undefined) {
        delete process.env.IDENTITY_SIGNING_KEYS;
      } else {
        process.env.IDENTITY_SIGNING_KEYS = originalKeys;
      }
    }

    moduleFixture.get(SigningKeyStore).put(record);
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns signing key metadata with cache headers', async () => {
    const response = await request(app.getHttpServer())
      .get(`/signing-keys/${record.clientId}/${record.keyId}`)
      .expect(200);

    expect(response.body).toEqual(record);
    expect(response.headers.etag).toMatch(/^".+"$/);
    expect(response.headers['cache-control']).toBe('public, max-age=30');
  });

  it('returns 304 when the ETag matches', async () => {
    const first = await request(app.getHttpServer())
      .get(`/signing-keys/${record.clientId}/${record.keyId}`)
      .expect(200);
    const second = await request(app.getHttpServer())
      .get(`/signing-keys/${record.clientId}/${record.keyId}`)
      .set('if-none-match', first.headers.etag)
      .expect(304);

    expect(second.headers.etag).toBe(first.headers.etag);
    expect(second.text ?? '').toBe('');
  });

  it('returns 404 for an unknown key', async () => {
    const response = await request(app.getHttpServer())
      .get('/signing-keys/biz_missing/key_missing')
      .expect(404);

    expect(response.body).toMatchObject({
      statusCode: 404,
      message: 'Signing key not found',
    });
    expect(response.headers['cache-control']).toBe('no-store');
  });
});
