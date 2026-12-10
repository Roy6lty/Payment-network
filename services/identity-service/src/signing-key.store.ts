import { Injectable } from '@nestjs/common';
import { signingKeyCacheKey } from '@app/signing-key-events';
import { createPublicKey, type KeyObject } from 'node:crypto';
import {
  type SigningKeyRecord,
  type SigningKeyStatus,
} from './signing-key.types.js';

const ENV_NAME = 'IDENTITY_SIGNING_KEYS';
const VALID_STATUSES: ReadonlySet<string> = new Set([
  'ACTIVE',
  'RETIRING',
  'REVOKED',
]);

@Injectable()
export class SigningKeyStore {
  private readonly keys = new Map<string, SigningKeyRecord>();

  constructor() {
    this.loadFromEnv(process.env[ENV_NAME]);
  }

  get(clientId: string, keyId: string): SigningKeyRecord | undefined {
    return this.keys.get(this.keyFor(clientId, keyId));
  }

  put(record: SigningKeyRecord): void {
    this.keys.set(this.keyFor(record.clientId, record.keyId), record);
  }

  revoke(clientId: string, keyId: string): SigningKeyRecord | undefined {
    const key = this.keyFor(clientId, keyId);
    const record = this.keys.get(key);

    if (!record) {
      return undefined;
    }

    const revoked: SigningKeyRecord = {
      ...record,
      status: 'REVOKED',
    };

    this.keys.set(key, revoked);
    return revoked;
  }

  private loadFromEnv(raw: string | undefined): void {
    if (raw === undefined || raw.trim() === '') {
      return;
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`${ENV_NAME} must be valid JSON`);
    }

    if (!Array.isArray(parsed)) {
      throw new Error(`${ENV_NAME} must be a JSON array`);
    }

    parsed.forEach((value, index) => {
      const record = this.parseRecord(value, index);
      const key = this.keyFor(record.clientId, record.keyId);

      if (this.keys.has(key)) {
        throw new Error(`${ENV_NAME} contains a duplicate key at index ${index}`);
      }

      this.keys.set(key, record);
    });
  }

  private parseRecord(value: unknown, index: number): SigningKeyRecord {
    if (typeof value !== 'object' || value === null) {
      throw new Error(`${ENV_NAME}[${index}] must be an object`);
    }

    const record = value as Record<string, unknown>;
    const clientId = record.clientId;
    const keyId = record.keyId;
    const algorithm = record.algorithm;
    const publicKey = record.publicKey;
    const status = record.status;
    const validFrom = record.validFrom;
    const validTo = record.validTo;

    if (typeof clientId !== 'string' || clientId.length === 0) {
      throw new Error(`${ENV_NAME}[${index}].clientId must be a string`);
    }

    if (typeof keyId !== 'string' || keyId.length === 0) {
      throw new Error(`${ENV_NAME}[${index}].keyId must be a string`);
    }

    if (algorithm !== 'Ed25519') {
      throw new Error(`${ENV_NAME}[${index}].algorithm must be "Ed25519"`);
    }

    if (typeof publicKey !== 'string' || publicKey.length === 0) {
      throw new Error(`${ENV_NAME}[${index}].publicKey must be a string`);
    }

    if (typeof status !== 'string' || !VALID_STATUSES.has(status)) {
      throw new Error(`${ENV_NAME}[${index}].status is invalid`);
    }

    if (validFrom !== undefined && !isDateString(validFrom)) {
      throw new Error(`${ENV_NAME}[${index}].validFrom must be a date`);
    }

    if (validTo !== undefined && !isDateString(validTo)) {
      throw new Error(`${ENV_NAME}[${index}].validTo must be a date`);
    }

    if (
      typeof validFrom === 'string' &&
      typeof validTo === 'string' &&
      Date.parse(validFrom) > Date.parse(validTo)
    ) {
      throw new Error(`${ENV_NAME}[${index}] validity window is inverted`);
    }

    let keyObject: KeyObject;

    try {
      keyObject = createPublicKey({
        key: Buffer.from(publicKey, 'base64'),
        format: 'der',
        type: 'spki',
      });
    } catch {
      throw new Error(
        `${ENV_NAME}[${index}].publicKey must be base64 SPKI DER`,
      );
    }

    if (keyObject.asymmetricKeyType !== 'ed25519') {
      throw new Error(`${ENV_NAME}[${index}].publicKey must be Ed25519`);
    }

    return {
      clientId,
      keyId,
      algorithm: 'Ed25519',
      publicKey,
      status: status as SigningKeyStatus,
      ...(typeof validFrom === 'string' ? { validFrom } : {}),
      ...(typeof validTo === 'string' ? { validTo } : {}),
    };
  }

  private keyFor(clientId: string, keyId: string): string {
    return signingKeyCacheKey(clientId, keyId);
  }
}

function isDateString(value: unknown): boolean {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}
