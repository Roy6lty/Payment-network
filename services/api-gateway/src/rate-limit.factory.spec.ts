import { createRateLimitStore } from './rate-limit.factory.js';
import {
  InMemoryRateLimitStore,
  RedisRateLimitStore,
  type RateLimitRedisClientLike,
} from './rate-limit.store.js';

class FakeRedis implements RateLimitRedisClientLike {
  connectCalls = 0;
  quitCalls = 0;

  async connect(): Promise<void> {
    this.connectCalls += 1;
  }

  async eval(): Promise<string> {
    return JSON.stringify({ allowed: true, buckets: [] });
  }

  async quit(): Promise<void> {
    this.quitCalls += 1;
  }
}

describe('createRateLimitStore', () => {
  it('falls back to NONCE_STORE for the mode', async () => {
    const store = await createRateLimitStore({ nodeEnv: 'test' });

    expect(store).toBeInstanceOf(InMemoryRateLimitStore);
  });

  it('refuses the in-memory store in production', async () => {
    await expect(
      createRateLimitStore({ mode: 'memory', nodeEnv: 'production' }),
    ).rejects.toThrow(
      'RATE_LIMIT_STORE=memory is not allowed in production',
    );
  });

  it('rejects an unknown store mode', async () => {
    await expect(
      createRateLimitStore({ mode: 'filesystem', nodeEnv: 'test' }),
    ).rejects.toThrow('RATE_LIMIT_STORE must be "memory" or "redis"');
  });

  it('requires REDIS_URL when Redis is selected', async () => {
    await expect(
      createRateLimitStore({ mode: 'redis', nodeEnv: 'test', redisUrl: '' }),
    ).rejects.toThrow('REDIS_URL is required when RATE_LIMIT_STORE=redis');
  });

  it('connects the Redis client and closes it on shutdown', async () => {
    const redis = new FakeRedis();
    const store = await createRateLimitStore({
      mode: 'redis',
      nodeEnv: 'test',
      redisUrl: 'redis://test',
      createRedisClient: () => redis,
    });

    expect(store).toBeInstanceOf(RedisRateLimitStore);
    expect(redis.connectCalls).toBe(1);

    if (!(store instanceof RedisRateLimitStore)) {
      throw new Error('Expected a Redis rate limit store');
    }

    await store.onModuleDestroy();
    expect(redis.quitCalls).toBe(1);
  });

  it('fails when the Redis connection cannot be established', async () => {
    const redis = new FakeRedis();
    redis.connect = async () => {
      throw new Error('connection refused');
    };

    await expect(
      createRateLimitStore({
        mode: 'redis',
        nodeEnv: 'test',
        redisUrl: 'redis://test',
        createRedisClient: () => redis,
      }),
    ).rejects.toThrow('Unable to connect to Redis for rate limiting');
  });
});
