import {
  SIGNING_KEY_REVOCATION_EVENT,
  SIGNING_KEY_REVOCATION_VERSION,
  buildSigningKeyRevokedEvent,
  parseSigningKeyRevokedEvent,
  signingKeyCacheKey,
  signingKeyEventRedisUrl,
} from './index.js';

const validEvent = {
  version: SIGNING_KEY_REVOCATION_VERSION,
  event: SIGNING_KEY_REVOCATION_EVENT,
  clientId: 'biz_invalidation',
  keyId: 'key_invalidation',
  revokedAt: '2026-12-08T13:30:44.000Z',
};

describe('parseSigningKeyRevokedEvent', () => {
  it('parses a valid event', () => {
    expect(parseSigningKeyRevokedEvent(JSON.stringify(validEvent))).toEqual(
      validEvent,
    );
  });

  it.each([
    ['malformed JSON', '{'],
    ['wrong version', JSON.stringify({ ...validEvent, version: 2 })],
    ['wrong event', JSON.stringify({ ...validEvent, event: 'other' })],
    ['missing client', JSON.stringify({ ...validEvent, clientId: '' })],
    ['missing key', JSON.stringify({ ...validEvent, keyId: '' })],
    ['invalid timestamp', JSON.stringify({ ...validEvent, revokedAt: 'nope' })],
  ])('rejects %s', (_name, raw) => {
    expect(parseSigningKeyRevokedEvent(raw)).toBeUndefined();
  });
});

describe('buildSigningKeyRevokedEvent', () => {
  it('builds a versioned event with a stable timestamp', () => {
    expect(
      buildSigningKeyRevokedEvent(
        { clientId: 'biz_invalidation', keyId: 'key_invalidation' },
        new Date('2026-12-08T13:30:44.000Z'),
      ),
    ).toEqual(validEvent);
  });
});

describe('signingKeyCacheKey', () => {
  it('does not collide when ids contain separators', () => {
    expect(signingKeyCacheKey('a:b', 'c')).not.toBe(
      signingKeyCacheKey('a', 'b:c'),
    );
  });
});

describe('signingKeyEventRedisUrl', () => {
  it('uses REDIS_URL and trims it', () => {
    expect(signingKeyEventRedisUrl({ REDIS_URL: ' redis://redis:6379 ' })).toBe(
      'redis://redis:6379',
    );
  });

  it('returns undefined for a missing or blank URL', () => {
    expect(signingKeyEventRedisUrl({})).toBeUndefined();
    expect(signingKeyEventRedisUrl({ REDIS_URL: '   ' })).toBeUndefined();
  });
});
