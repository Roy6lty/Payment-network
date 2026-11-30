var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createPublicKey } from 'node:crypto';
import { SigningKeyResolver, } from './signing-key.types.js';
import { TtlCache } from './ttl-cache.js';
const DEFAULT_CACHE_TTL_MS = 60_000;
const DEFAULT_NEGATIVE_TTL_MS = 2_000;
const DEFAULT_MAX_ENTRIES = 10_000;
const DEFAULT_TIMEOUT_MS = 2_000;
const VALID_STATUSES = new Set(['ACTIVE', 'RETIRING', 'REVOKED']);
let IdentitySigningKeyResolver = class IdentitySigningKeyResolver extends SigningKeyResolver {
    cacheTtlMs = this.numberFromEnv('SIGNING_KEY_CACHE_TTL_MS', DEFAULT_CACHE_TTL_MS);
    negativeTtlMs = this.numberFromEnv('SIGNING_KEY_NEGATIVE_CACHE_TTL_MS', DEFAULT_NEGATIVE_TTL_MS);
    timeoutMs = this.numberFromEnv('IDENTITY_SERVICE_TIMEOUT_MS', DEFAULT_TIMEOUT_MS);
    cache = new TtlCache(this.numberFromEnv('SIGNING_KEY_CACHE_MAX_ENTRIES', DEFAULT_MAX_ENTRIES), this.cacheTtlMs);
    inFlight = new Map();
    async resolve(clientId, keyId) {
        const cacheKey = `${clientId}:${keyId}`;
        const cached = this.cache.get(cacheKey);
        if (cached !== undefined) {
            return cached;
        }
        const pending = this.inFlight.get(cacheKey);
        if (pending) {
            return pending;
        }
        const load = this.load(clientId, keyId)
            .then((key) => {
            this.cache.set(cacheKey, key, key ? this.cacheTtlMs : this.negativeTtlMs);
            return key;
        })
            .finally(() => {
            this.inFlight.delete(cacheKey);
        });
        this.inFlight.set(cacheKey, load);
        return load;
    }
    async load(clientId, keyId) {
        const baseUrl = process.env.IDENTITY_SERVICE_URL ?? 'http://localhost:3002';
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
        let response;
        try {
            response = await fetch(`${baseUrl}/signing-keys/${encodeURIComponent(clientId)}/${encodeURIComponent(keyId)}`, {
                headers: { accept: 'application/json' },
                signal: controller.signal,
            });
        }
        catch {
            throw new ServiceUnavailableException('Identity service is unavailable');
        }
        finally {
            clearTimeout(timeout);
        }
        if (response.status === 404) {
            return null;
        }
        if (!response.ok) {
            throw new ServiceUnavailableException('Identity service is unavailable');
        }
        const record = (await response.json().catch(() => undefined));
        if (!this.isValidRecord(record, clientId, keyId)) {
            throw new ServiceUnavailableException('Identity service returned an invalid signing key');
        }
        const validFrom = record.validFrom
            ? Date.parse(record.validFrom)
            : undefined;
        const validTo = record.validTo ? Date.parse(record.validTo) : undefined;
        if ((validFrom !== undefined && Number.isNaN(validFrom)) ||
            (validTo !== undefined && Number.isNaN(validTo))) {
            throw new ServiceUnavailableException('Identity service returned an invalid signing key window');
        }
        let keyObject;
        try {
            keyObject = createPublicKey({
                key: Buffer.from(record.publicKey, 'base64'),
                format: 'der',
                type: 'spki',
            });
        }
        catch {
            throw new ServiceUnavailableException('Identity service returned an invalid public key');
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
    isValidRecord(record, clientId, keyId) {
        return Boolean(record &&
            record.clientId === clientId &&
            record.keyId === keyId &&
            record.algorithm === 'Ed25519' &&
            typeof record.publicKey === 'string' &&
            record.publicKey.length > 0 &&
            VALID_STATUSES.has(record.status));
    }
    numberFromEnv(name, fallback) {
        const parsed = Number(process.env[name]);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    }
};
IdentitySigningKeyResolver = __decorate([
    Injectable()
], IdentitySigningKeyResolver);
export { IdentitySigningKeyResolver };
//# sourceMappingURL=signing-key.resolver.js.map