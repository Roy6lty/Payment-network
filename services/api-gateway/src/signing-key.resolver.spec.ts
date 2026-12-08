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

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete process.env.SIGNING_KEY_CACHE_TTL_MS;
  });

  function mockIdentity(record: object): void {
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => record,
    });
    globalThis.fetch = fetchMock as typeof fetch;
  }

  it('refreshes a revoked key after the default 30 second SLA', async () => {
    mockIdentity(active);

    const resolver = new IdentitySigningKeyResolver();

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(29_999);
    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    mockIdentity(revoked);
    vi.advanceTimersByTime(2);

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('REVOKED');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('honours a shorter configured TTL', async () => {
    process.env.SIGNING_KEY_CACHE_TTL_MS = '5000';
    mockIdentity(active);

    const resolver = new IdentitySigningKeyResolver();

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('ACTIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    mockIdentity(revoked);
    vi.advanceTimersByTime(5_001);

    expect((await resolver.resolve(clientId, keyId))?.status).toBe('REVOKED');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
