import { createTestKeyPair } from '../../../test/signing-helpers.js';
import { SigningKeyStore } from './signing-key.store.js';
import type { SigningKeyRecord } from './signing-key.types.js';

function withSigningKeys(value: string | undefined, run: () => void): void {
  const original = process.env.IDENTITY_SIGNING_KEYS;

  if (value === undefined) {
    delete process.env.IDENTITY_SIGNING_KEYS;
  } else {
    process.env.IDENTITY_SIGNING_KEYS = value;
  }

  try {
    run();
  } finally {
    if (original === undefined) {
      delete process.env.IDENTITY_SIGNING_KEYS;
    } else {
      process.env.IDENTITY_SIGNING_KEYS = original;
    }
  }
}

function makeRecord(): SigningKeyRecord {
  const keyPair = createTestKeyPair();

  return {
    clientId: 'biz_store_test',
    keyId: 'key_store_test',
    algorithm: 'Ed25519',
    publicKey: keyPair.publicKeyDerBase64,
    status: 'ACTIVE',
    validFrom: '2020-01-01T00:00:00.000Z',
    validTo: '2099-01-01T00:00:00.000Z',
  };
}

describe('SigningKeyStore', () => {
  it('loads keys from IDENTITY_SIGNING_KEYS', () => {
    const record = makeRecord();

    withSigningKeys(JSON.stringify([record]), () => {
      const store = new SigningKeyStore();

      expect(store.get(record.clientId, record.keyId)).toEqual(record);
    });
  });

  it('returns undefined for an unknown key', () => {
    withSigningKeys(undefined, () => {
      const store = new SigningKeyStore();

      expect(store.get('biz_missing', 'key_missing')).toBeUndefined();
    });
  });

  it('rejects malformed JSON', () => {
    withSigningKeys('{', () => {
      expect(() => new SigningKeyStore()).toThrow(
        'IDENTITY_SIGNING_KEYS must be valid JSON',
      );
    });
  });

  it('rejects an invalid public key', () => {
    const record = { ...makeRecord(), publicKey: 'not-a-public-key' };

    withSigningKeys(JSON.stringify([record]), () => {
      expect(() => new SigningKeyStore()).toThrow(
        'IDENTITY_SIGNING_KEYS[0].publicKey must be base64 SPKI DER',
      );
    });
  });

  it('rejects duplicate keys', () => {
    const record = makeRecord();

    withSigningKeys(JSON.stringify([record, record]), () => {
      expect(() => new SigningKeyStore()).toThrow(
        'IDENTITY_SIGNING_KEYS contains a duplicate key at index 1',
      );
    });
  });

  it('rejects an inverted validity window', () => {
    const record = {
      ...makeRecord(),
      validFrom: '2099-01-01T00:00:00.000Z',
      validTo: '2020-01-01T00:00:00.000Z',
    };

    withSigningKeys(JSON.stringify([record]), () => {
      expect(() => new SigningKeyStore()).toThrow(
        'IDENTITY_SIGNING_KEYS[0] validity window is inverted',
      );
    });
  });

  it('revokes an existing key', () => {
    const record = makeRecord();

    withSigningKeys(JSON.stringify([record]), () => {
      const store = new SigningKeyStore();
      const revoked = store.revoke(record.clientId, record.keyId);

      expect(revoked).toEqual({ ...record, status: 'REVOKED' });
      expect(store.get(record.clientId, record.keyId)).toEqual({
        ...record,
        status: 'REVOKED',
      });
    });
  });

  it('returns undefined when revoking an unknown key', () => {
    withSigningKeys(undefined, () => {
      const store = new SigningKeyStore();

      expect(store.revoke('biz_missing', 'key_missing')).toBeUndefined();
    });
  });
});
