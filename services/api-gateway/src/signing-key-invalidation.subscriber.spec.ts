import {
  SIGNING_KEY_REVOCATION_CHANNEL,
  SIGNING_KEY_REVOCATION_EVENT,
  SIGNING_KEY_REVOCATION_VERSION,
} from '@app/signing-key-events';
import { FakeSigningKeyInvalidationRedis } from '../../../test/fake-signing-key-invalidation-redis.js';
import type { SigningKeyResolver } from './signing-key.types.js';
import {
  SigningKeyInvalidationSubscriber,
  createSigningKeyInvalidationSubscriber,
} from './signing-key-invalidation.subscriber.js';

function makeResolver(): {
  resolver: SigningKeyResolver;
  invalidate: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
} {
  const invalidate = vi.fn();
  const clear = vi.fn();

  return {
    resolver: {
      resolve: vi.fn(),
      invalidate,
      clear,
    } as unknown as SigningKeyResolver,
    invalidate,
    clear,
  };
}

const validEvent = {
  version: SIGNING_KEY_REVOCATION_VERSION,
  event: SIGNING_KEY_REVOCATION_EVENT,
  clientId: 'biz_invalidation',
  keyId: 'key_invalidation',
  revokedAt: '2026-12-08T13:30:44.000Z',
};

describe('SigningKeyInvalidationSubscriber', () => {
  it('subscribes and invalidates the matching cache entry', async () => {
    const { resolver, invalidate } = makeResolver();
    const redis = new FakeSigningKeyInvalidationRedis();
    const subscriber = new SigningKeyInvalidationSubscriber(resolver, redis);

    await subscriber.onModuleInit();

    expect(redis.subscribe).toHaveBeenCalledWith(
      SIGNING_KEY_REVOCATION_CHANNEL,
      expect.any(Function),
    );

    redis.emitMessage(JSON.stringify(validEvent));

    expect(invalidate).toHaveBeenCalledWith(
      validEvent.clientId,
      validEvent.keyId,
    );
  });

  it('ignores invalid events', async () => {
    const { resolver, invalidate } = makeResolver();
    const redis = new FakeSigningKeyInvalidationRedis();
    const subscriber = new SigningKeyInvalidationSubscriber(resolver, redis);

    await subscriber.onModuleInit();
    redis.emitMessage('{');

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('subscribes after a late Redis ready', async () => {
    const { resolver, invalidate } = makeResolver();
    const redis = new FakeSigningKeyInvalidationRedis();
    redis.connect.mockRejectedValueOnce(new Error('redis down'));
    const subscriber = new SigningKeyInvalidationSubscriber(resolver, redis);

    await subscriber.onModuleInit();
    expect(redis.subscribe).not.toHaveBeenCalled();

    redis.emitReady();
    await vi.waitFor(() => {
      expect(redis.subscribe).toHaveBeenCalledTimes(1);
    });

    redis.emitMessage(JSON.stringify(validEvent));
    expect(invalidate).toHaveBeenCalledWith(
      validEvent.clientId,
      validEvent.keyId,
    );
  });

  it('clears the cache on every Redis ready, including the first', async () => {
    const { resolver, clear } = makeResolver();
    const redis = new FakeSigningKeyInvalidationRedis();
    const subscriber = new SigningKeyInvalidationSubscriber(resolver, redis);

    await subscriber.onModuleInit();

    redis.emitReady();
    expect(clear).toHaveBeenCalledTimes(1);

    redis.emitReady();
    expect(clear).toHaveBeenCalledTimes(2);
  });

  it('quits Redis on shutdown', async () => {
    const { resolver } = makeResolver();
    const redis = new FakeSigningKeyInvalidationRedis();
    const subscriber = new SigningKeyInvalidationSubscriber(resolver, redis);

    await subscriber.onModuleInit();
    await subscriber.onModuleDestroy();

    expect(redis.quit).toHaveBeenCalledTimes(1);
  });

  it('stays on the TTL path when Redis is not configured', async () => {
    const { resolver } = makeResolver();
    const subscriber = createSigningKeyInvalidationSubscriber(resolver, {
      redisUrl: '',
    });

    await expect(subscriber.onModuleInit()).resolves.toBeUndefined();
    await expect(subscriber.onModuleDestroy()).resolves.toBeUndefined();
  });
});
