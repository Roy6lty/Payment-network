import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { signingKeyCacheKey } from '@app/signing-key-events';
import { createPublicKey, type KeyObject } from 'node:crypto';
import {
  SigningKeyResolver,
  type ResolvedSigningKey,
  type SigningKeyRecord,
} from './signing-key.types.js';
import { TtlCache } from './ttl-cache.js';

const DEFAULT_CACHE_TTL_MS = 30_000;
const DEFAULT_NEGATIVE_TTL_MS = 2_000;
const DEFAULT_MAX_ENTRIES = 10_000;
const DEFAULT_TIMEOUT_MS = 2_000;
const VALID_STATUSES = new Set(['ACTIVE', 'RETIRING', 'REVOKED']);

@Injectable()
export class IdentitySigningKeyResolver extends SigningKeyResolver {
  private readonly cacheTtlMs = this.numberFromEnv(
    'SIGNING_KEY_CACHE_TTL_MS',
    DEFAULT_CACHE_TTL_MS,
  );
  private readonly negativeTtlMs = this.numberFromEnv(
    'SIGNING_KEY_NEGATIVE_CACHE_TTL_MS',
    DEFAULT_NEGATIVE_TTL_MS, //negative cahce ttl
  );
  private readonly timeoutMs = this.numberFromEnv(
    'IDENTITY_SERVICE_TIMEOUT_MS',
    DEFAULT_TIMEOUT_MS,
  );
  private readonly cache = new TtlCache<ResolvedSigningKey | null>(
    this.numberFromEnv('SIGNING_KEY_CACHE_MAX_ENTRIES', DEFAULT_MAX_ENTRIES),
    this.cacheTtlMs,
  );
  private readonly inFlight = new Map<
    string,
    Promise<ResolvedSigningKey | null>
  >();
  private readonly cacheVersions = new Map<string, number>();
  private cacheGeneration = 0;

  async resolve(
    clientId: string,
    keyId: string,
  ): Promise<ResolvedSigningKey | null> {
    const cacheKey = signingKeyCacheKey(clientId, keyId);
    const cached = this.cache.get(cacheKey);

    if (cached !== undefined) {
      return cached;
    }

    //check if its in flight
    const pending = this.inFlight.get(cacheKey);

    if (pending) {
      return pending;
    }

    //load cache version
    const loadVersion = this.cacheVersions.get(cacheKey) ?? 0;
    const loadGeneration = this.cacheGeneration;
    let load: Promise<ResolvedSigningKey | null>;

    load = this.load(clientId, keyId)
      .then((key) => {
        if (
          this.cacheGeneration === loadGeneration &&
          (this.cacheVersions.get(cacheKey) ?? 0) === loadVersion
        ) {
          this.cache.set(
            cacheKey,
            key,
            key ? this.cacheTtlMs : this.negativeTtlMs,
          );
        }

        return key;
      })
      .finally(() => {
        if (this.inFlight.get(cacheKey) === load) {
          this.inFlight.delete(cacheKey);
          this.cacheVersions.delete(cacheKey);
        }
      });

    this.inFlight.set(cacheKey, load);
    return load;
  }

  invalidate(clientId: string, keyId: string): void {
    const cacheKey = signingKeyCacheKey(clientId, keyId);

    if (this.inFlight.has(cacheKey)) {
      this.cacheVersions.set(
        cacheKey,
        (this.cacheVersions.get(cacheKey) ?? 0) + 1,
      );
    }

    this.cache.delete(cacheKey);
    this.inFlight.delete(cacheKey);
  }

  clear(): void {
    this.cacheGeneration += 1;
    this.cacheVersions.clear();
    this.cache.clear();
    this.inFlight.clear();
  }

  private async load(
    clientId: string,
    keyId: string,
  ): Promise<ResolvedSigningKey | null> {
    // makes request to identity service
    // vlaidtaes the response to return the signgin key signatures
    const baseUrl = process.env.IDENTITY_SERVICE_URL ?? 'http://localhost:3002';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: globalThis.Response;

    try {
      response = await fetch(
        `${baseUrl}/signing-keys/${encodeURIComponent(clientId)}/${encodeURIComponent(keyId)}`,
        {
          headers: { accept: 'application/json' },
          signal: controller.signal,
        },
      );
    } catch {
      throw new ServiceUnavailableException('Identity service is unavailable');
    } finally {
      clearTimeout(timeout);
    }

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new ServiceUnavailableException('Identity service is unavailable');
    }

    const record = (await response.json().catch(() => undefined)) as
      | SigningKeyRecord
      | undefined;

    if (!this.isValidRecord(record, clientId, keyId)) {
      throw new ServiceUnavailableException(
        'Identity service returned an invalid signing key',
      );
    }

    const validFrom = record.validFrom
      ? Date.parse(record.validFrom)
      : undefined;
    const validTo = record.validTo ? Date.parse(record.validTo) : undefined;

    if (
      (validFrom !== undefined && Number.isNaN(validFrom)) ||
      (validTo !== undefined && Number.isNaN(validTo))
    ) {
      throw new ServiceUnavailableException(
        'Identity service returned an invalid signing key window',
      );
    }

    let keyObject: KeyObject;

    try {
      keyObject = createPublicKey({
        key: Buffer.from(record.publicKey, 'base64'),
        format: 'der',
        type: 'spki',
      });
    } catch {
      throw new ServiceUnavailableException(
        'Identity service returned an invalid public key',
      );
    }

    return {
      clientId: record.clientId,
      keyId: record.keyId,
      keyObject,
      status: record.status,
      validFrom,
      validTo,
    };
  }

  private isValidRecord(
    record: SigningKeyRecord | undefined,
    clientId: string,
    keyId: string,
  ): record is SigningKeyRecord {
    return Boolean(
      record &&
        record.clientId === clientId &&
        record.keyId === keyId &&
        record.algorithm === 'Ed25519' &&
        typeof record.publicKey === 'string' &&
        record.publicKey.length > 0 &&
        VALID_STATUSES.has(record.status),
    );
  }

  private numberFromEnv(name: string, fallback: number): number {
    const parsed = Number(process.env[name]);

    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}
