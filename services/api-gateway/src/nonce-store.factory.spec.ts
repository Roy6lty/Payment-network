import {
  InMemoryNonceStore,
  RedisNonceStore,
  type RedisClientLike,
} from './nonce.store.js';
import { createNonceStore } from './nonce-store.factory.js';

class FakeRedis implements RedisClientLike {
  readonly entries = new Map<
    string,
    { value: string; expiresAt: number }
  >();
  connectCalls = 0;
  quitCalls = 0;

  async connect(): Promise<void> {
    this.connectCalls += 1;
  }

  async quit(): Promise<void> {
    this.quitCalls += 1;
  }

  async set(
    key: string,
    value: string,
    options: { NX: true; PX: number },
  ): Promise<string | null> {
    const now = Date.now();
    const existing = this.entries.get(key);

    if (options.NX && existing && existing.expiresAt > now) {
      return null;
    }

    this.entries.set(key, { value, expiresAt: now + options.PX });
    return 'OK';
  }
}

describe('createNonceStore', () => {
  it('requires an explicit NONCE_STORE', async () => {
    await expect(
      createNonceStore({ mode: '', nodeEnv: 'test' }),
    ).rejects.toThrow('NONCE_STORE is required');
  });

  it('uses the in-memory store when explicitly selected', async () => {
    const store = await createNonceStore({ mode: 'memory', nodeEnv: 'test' });

    expect(store).toBeInstanceOf(InMemoryNonceStore);
  });

  it('refuses the in-memory store in production', async () => {
    await expect(
      createNonceStore({ mode: 'memory', nodeEnv: 'production' }),
    ).rejects.toThrow('NONCE_STORE=memory is not allowed in production');
  });

  it('rejects an unknown store mode', async () => {
    await expect(
      createNonceStore({ mode: 'filesystem', nodeEnv: 'test' }),
    ).rejects.toThrow('NONCE_STORE must be "memory" or "redis"');
  });

  it('requires REDIS_URL when Redis is selected', async () => {
    await expect(
      createNonceStore({ mode: 'redis', nodeEnv: 'test', redisUrl: '' }),
    ).rejects.toThrow('REDIS_URL is required when NONCE_STORE=redis');
  });

  it('connects the Redis client and rejects replays across instances', async () => {
    const redis = new FakeRedis();
    const config = {
      mode: 'redis',
      nodeEnv: 'test',
      redisUrl: 'redis://test',
      createRedisClient: () => redis,
    };
    const first = await createNonceStore(config);
    const second = await createNonceStore(config);

    expect(first).toBeInstanceOf(RedisNonceStore);
    expect(second).toBeInstanceOf(RedisNonceStore);
    expect(redis.connectCalls).toBe(2);

    await expect(first.consume('biz_1', 'nonce_1', 1_000)).resolves.toBe(true);
    await expect(second.consume('biz_1', 'nonce_1', 1_000)).resolves.toBe(false);
    expect([...redis.entries.keys()]).toEqual([
      `nonce:${JSON.stringify(['biz_1', 'nonce_1'])}`,
    ]);
  });

  it('accepts the same nonce again after the Redis TTL expires', async () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const redis = new FakeRedis();
      const store = await createNonceStore({
        mode: 'redis',
        nodeEnv: 'test',
        redisUrl: 'redis://test',
        createRedisClient: () => redis,
      });

      await expect(store.consume('biz_1', 'nonce_1', 1_000)).resolves.toBe(
        true,
      );
      await expect(store.consume('biz_1', 'nonce_1', 1_000)).resolves.toBe(
        false,
      );

      vi.setSystemTime(new Date('2026-01-01T00:00:01.001Z'));

      await expect(store.consume('biz_1', 'nonce_1', 1_000)).resolves.toBe(
        true,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes the Redis client on shutdown', async () => {
    const redis = new FakeRedis();
    const store = await createNonceStore({
      mode: 'redis',
      nodeEnv: 'test',
      redisUrl: 'redis://test',
      createRedisClient: () => redis,
    });

    await store.onModuleDestroy();

    expect(redis.quitCalls).toBe(1);
  });

  it('fails when the Redis connection cannot be established', async () => {
    const redis = new FakeRedis();
    redis.connect = async () => {
      throw new Error('connection refused');
    };

    await expect(
      createNonceStore({
        mode: 'redis',
        nodeEnv: 'test',
        redisUrl: 'redis://test',
        createRedisClient: () => redis,
      }),
    ).rejects.toThrow('Unable to connect to Redis for nonce storage');
  });
});
