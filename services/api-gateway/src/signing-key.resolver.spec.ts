import { createTestKeyPair } from '../../../test/signing-helpers.js';
import { IdentitySigningKeyResolver } from './signing-key.resolver.js';

describe('IdentitySigningKeyResolver cache', () => {
  const clientId = 'biz_revocation';
  const keyId = 'key_revocation';
  const keyPair = createTestKeyPair();
  const active = {
    clientId,
    keyId,
    algorithm: 'Ed25519',
    publicKey: keyPair.publicKeyDerBase64,
    status: 'ACTIVE',
  };
  const revoked = { ...active, status: 'REVOKED' };

  let originalFetch: typeof globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;
  let identityRecord: object;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    originalFetch = globalThis.fetch;
    identityRecord = active;
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => identityRecord,
    }));
    globalThis.fetch = fetchMock as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete process.env.SIGNING_KEY_CACHE_TTL_MS;
  });

  it('refreshes a revoked key after the default 30 second SLA', async () => {
    const resolver = new IdentitySigningKeyResolver();

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(29_999);
    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    identityRecord = revoked;
    vi.advanceTimersByTime(2);

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('REVOKED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('honours a shorter configured TTL', async () => {
    process.env.SIGNING_KEY_CACHE_TTL_MS = '5000';
    const resolver = new IdentitySigningKeyResolver();

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    identityRecord = revoked;
    vi.advanceTimersByTime(5_001);

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('REVOKED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('invalidates a cached key immediately', async () => {
    const resolver = new IdentitySigningKeyResolver();

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    identityRecord = revoked;
    resolver.invalidate(clientId, keyId);

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('REVOKED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not suppress an unrelated in-flight cache write', async () => {
    const resolver = new IdentitySigningKeyResolver();
    const otherClientId = 'biz_other';
    const otherKeyId = 'key_other';
    let resolvePrimary!: (response: {
      ok: boolean;
      status: number;
      json: () => Promise<object>;
    }) => void;
    let resolveOther!: (response: {
      ok: boolean;
      status: number;
      json: () => Promise<object>;
    }) => void;

    fetchMock
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolvePrimary = resolve)),
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveOther = resolve)),
      );

    const primary = resolver.resolve(clientId, keyId);
    const other = resolver.resolve(otherClientId, otherKeyId);

    resolver.invalidate(clientId, keyId);

    resolvePrimary({
      ok: true,
      status: 200,
      json: async () => active,
    });
    await expect(primary).resolves.toMatchObject({ status: 'ACTIVE' });

    resolveOther({
      ok: true,
      status: 200,
      json: async () => ({ ...active, clientId: otherClientId, keyId: otherKeyId }),
    });
    await expect(other).resolves.toMatchObject({
      clientId: otherClientId,
      keyId: otherKeyId,
      status: 'ACTIVE',
    });

    await resolver.resolve(otherClientId, otherKeyId);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('clears the cache immediately', async () => {
    const resolver = new IdentitySigningKeyResolver();

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    identityRecord = revoked;
    resolver.clear();

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('REVOKED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not let a pre-clear in-flight load repopulate the cache', async () => {
    const resolver = new IdentitySigningKeyResolver();
    let resolveFetch!: (response: {
      ok: boolean;
      status: number;
      json: () => Promise<object>;
    }) => void;

    fetchMock.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFetch = resolve)),
    );

    const staleLoad = resolver.resolve(clientId, keyId);

    resolver.clear();
    resolveFetch({
      ok: true,
      status: 200,
      json: async () => active,
    });
    await expect(staleLoad).resolves.toMatchObject({ status: 'ACTIVE' });

    identityRecord = revoked;
    expect((await resolver.resolve(clientId, keyId))?.status).toBe('REVOKED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
