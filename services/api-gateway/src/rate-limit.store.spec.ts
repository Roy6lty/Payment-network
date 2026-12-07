import {
  InMemoryRateLimitStore,
  RedisRateLimitStore,
  type RateLimitRedisClientLike,
} from './rate-limit.store.js';
import type { RateLimitBucket, RateLimitPolicy } from './rate-limit.types.js';

const policy = (overrides: Partial<RateLimitPolicy> = {}): RateLimitPolicy => ({
  name: 'test',
  limit: 2,
  windowMs: 1000,
  burst: 2,
  cost: 1,
  ...overrides,
});

const bucket = (
  key: string,
  overrides: Partial<RateLimitPolicy> = {},
): RateLimitBucket => ({ key, policy: policy(overrides) });

describe('InMemoryRateLimitStore', () => {
  let now: number;

  beforeEach(() => {
    now = 0;
  });

  it('consumes tokens and refills at the configured rate', async () => {
    const store = new InMemoryRateLimitStore(() => now);
    const global = bucket('rate:{biz_1}:global');

    const first = await store.consume([global]);
    expect(first[0]).toMatchObject({
      allowed: true,
      limit: 2,
      remaining: 1,
      retryAfterMs: 0,
    });

    const second = await store.consume([global]);
    expect(second[0]).toMatchObject({
      allowed: true,
      remaining: 0,
    });

    const denied = await store.consume([global]);
    expect(denied[0]).toMatchObject({
      allowed: false,
      remaining: 0,
      retryAfterMs: 500,
    });

    now = 500;

    const refilled = await store.consume([global]);
    expect(refilled[0].allowed).toBe(true);
    expect(refilled[0].remaining).toBe(0);
  });

  it('does not consume any bucket when one bucket is exhausted', async () => {
    const store = new InMemoryRateLimitStore(() => now);
    const global = bucket('rate:{biz_1}:global', { limit: 10, burst: 10 });
    const route = bucket('rate:{biz_1}:route:create', { limit: 1, burst: 1 });

    const first = await store.consume([global, route]);
    expect(first.map((result) => result.allowed)).toEqual([true, true]);
    expect(first[0].remaining).toBe(9);
    expect(first[1].remaining).toBe(0);

    const second = await store.consume([global, route]);
    expect(second.map((result) => result.allowed)).toEqual([true, false]);

    const globalOnly = await store.consume([global]);
    expect(globalOnly[0].remaining).toBe(8);
  });

  it('reports the window limit separately from the burst capacity', async () => {
    const store = new InMemoryRateLimitStore(() => now);

    const result = await store.consume([
      bucket('rate:{biz_1}:global', { limit: 10, burst: 2 }),
    ]);

    expect(result[0]).toMatchObject({
      allowed: true,
      limit: 10,
      remaining: 1,
    });
  });

  it('keeps clients in independent buckets', async () => {
    const store = new InMemoryRateLimitStore(() => now);
    const firstClient = bucket('rate:{biz_1}:global', { limit: 1, burst: 1 });
    const secondClient = bucket('rate:{biz_2}:global', { limit: 1, burst: 1 });

    await expect(store.consume([firstClient])).resolves.toMatchObject([
      { allowed: true },
    ]);
    await expect(store.consume([firstClient])).resolves.toMatchObject([
      { allowed: false },
    ]);
    await expect(store.consume([secondClient])).resolves.toMatchObject([
      { allowed: true },
    ]);
  });
});

describe('RedisRateLimitStore', () => {
  it('sends every bucket and policy to the atomic Lua script', async () => {
    const client: RateLimitRedisClientLike & {
      eval: ReturnType<typeof vi.fn>;
    } = {
      connect: vi.fn(),
      quit: vi.fn(),
      eval: vi.fn().mockResolvedValue(
        JSON.stringify({
          allowed: true,
          buckets: [
            {
              key: 'rate:{biz_1}:global',
              allowed: true,
              limit: 2,
              remaining: 1,
              resetMs: 500,
              retryAfterMs: 0,
            },
          ],
        }),
      ),
    };
    const store = new RedisRateLimitStore(client);

    const result = await store.consume([
      bucket('rate:{biz_1}:global'),
    ]);

    expect(result[0]).toMatchObject({ allowed: true, remaining: 1 });
    expect(client.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('TIME')"),
      {
        keys: ['rate:{biz_1}:global'],
        arguments: ['1', '2', '2', '0.002', '1', '2000'],
      },
    );
  });
});
