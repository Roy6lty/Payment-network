import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import type {
  RateLimitBucket,
  RateLimitBucketResult,
  RateLimitPolicy,
} from './rate-limit.types.js';

export interface RateLimitRedisClientLike {
  connect(): Promise<unknown>;
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
  quit(): Promise<unknown>;
}

export abstract class RateLimitStore {
  abstract consume(
    buckets: RateLimitBucket[],
  ): Promise<RateLimitBucketResult[]>;
}

interface BucketState {
  tokens: number;
  lastRefillMs: number;
  expiresAt: number;
}

const TOKEN_BUCKET_SCRIPT = `
local count = tonumber(ARGV[1])
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local buckets = {}
local allowed = true

for i = 1, count do
  local base = 1 + (i - 1) * 5
  local limit = tonumber(ARGV[base + 1])
  local capacity = tonumber(ARGV[base + 2])
  local refillPerMs = tonumber(ARGV[base + 3])
  local cost = tonumber(ARGV[base + 4])
  local ttlMs = tonumber(ARGV[base + 5])
  local key = KEYS[i]

  local data = redis.call('HMGET', key, 'tokens', 'timestamp')
  local tokens = tonumber(data[1])
  local timestamp = tonumber(data[2])

  if tokens == nil then
    tokens = capacity
  end
  if timestamp == nil then
    timestamp = now
  end
  if now > timestamp then
    tokens = math.min(capacity, tokens + (now - timestamp) * refillPerMs)
  end

  local bucketAllowed = tokens >= cost
  local retryAfterMs = 0

  if not bucketAllowed then
    allowed = false
    retryAfterMs = math.ceil((cost - tokens) / refillPerMs)
  end

  buckets[i] = {
    key = key,
    allowed = bucketAllowed,
    limit = limit,
    capacity = capacity,
    remaining = math.floor(tokens),
    resetMs = math.ceil((capacity - tokens) / refillPerMs),
    retryAfterMs = retryAfterMs,
    tokens = tokens,
    timestamp = now,
    cost = cost,
    ttlMs = ttlMs,
    refillPerMs = refillPerMs,
  }
end

if allowed then
  for i = 1, count do
    local bucket = buckets[i]
    local tokens = bucket.tokens - bucket.cost

    redis.call('HSET', bucket.key, 'tokens', tokens, 'timestamp', bucket.timestamp)
    redis.call('PEXPIRE', bucket.key, bucket.ttlMs)

    bucket.tokens = tokens
    bucket.remaining = math.floor(tokens)
    bucket.resetMs = math.ceil((bucket.capacity - tokens) / bucket.refillPerMs)
  end
end

local output = { allowed = allowed, buckets = {} }

for i = 1, count do
  local bucket = buckets[i]
  output.buckets[i] = {
    key = bucket.key,
    allowed = bucket.allowed,
    limit = bucket.limit,
    remaining = bucket.remaining,
    resetMs = bucket.resetMs,
    retryAfterMs = bucket.retryAfterMs,
  }
end

return cjson.encode(output)
`;

export class InMemoryRateLimitStore
  extends RateLimitStore
  implements OnModuleDestroy
{
  private readonly buckets = new Map<string, BucketState>();
  private readonly sweeper = setInterval(() => this.sweep(), 60_000);

  constructor(private readonly now: () => number = Date.now) {
    super();
    this.sweeper.unref();
  }

  async consume(
    buckets: RateLimitBucket[],
  ): Promise<RateLimitBucketResult[]> {
    const now = this.now();
    const results: RateLimitBucketResult[] = [];
    let allowed = true;

    for (const bucket of buckets) {
      const result = this.evaluate(bucket, now);

      if (!result.allowed) {
        allowed = false;
      }

      results.push(result);
    }

    if (!allowed) {
      return results;
    }

    for (let index = 0; index < buckets.length; index += 1) {
      const bucket = buckets[index];
      const result = results[index];
      const tokens = this.availableTokens(bucket, now) - bucket.policy.cost;

      this.buckets.set(bucket.key, {
        tokens,
        lastRefillMs: now,
        expiresAt: now + ttlMs(bucket.policy),
      });

      result.remaining = Math.floor(tokens);
      result.resetMs = resetMs(bucket.policy, tokens);
    }

    return results;
  }

  reset(): void {
    this.buckets.clear();
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  private evaluate(
    bucket: RateLimitBucket,
    now: number,
  ): RateLimitBucketResult {
    const tokens = this.availableTokens(bucket, now);
    const allowed = tokens >= bucket.policy.cost;
    const retryAfterMs = allowed
      ? 0
      : Math.ceil(
          (bucket.policy.cost - tokens) /
            refillPerMs(bucket.policy),
        );

    return {
      key: bucket.key,
      allowed,
      limit: bucket.policy.limit,
      remaining: Math.floor(tokens),
      resetMs: resetMs(bucket.policy, tokens),
      retryAfterMs,
    };
  }

  private availableTokens(bucket: RateLimitBucket, now: number): number {
    const state = this.buckets.get(bucket.key);

    if (!state || state.expiresAt <= now) {
      return bucket.policy.burst;
    }

    if (now <= state.lastRefillMs) {
      return Math.min(bucket.policy.burst, state.tokens);
    }

    return Math.min(
      bucket.policy.burst,
      state.tokens + (now - state.lastRefillMs) * refillPerMs(bucket.policy),
    );
  }

  private sweep(): void {
    const now = this.now();

    for (const [key, state] of this.buckets) {
      if (state.expiresAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}

@Injectable()
export class RedisRateLimitStore
  extends RateLimitStore
  implements OnModuleDestroy
{
  constructor(private readonly client: RateLimitRedisClientLike) {
    super();
  }

  async consume(
    buckets: RateLimitBucket[],
  ): Promise<RateLimitBucketResult[]> {
    if (buckets.length === 0) {
      return [];
    }

    const keys = buckets.map((bucket) => bucket.key);
    const args: string[] = [String(buckets.length)];

    for (const bucket of buckets) {
      args.push(
        String(bucket.policy.limit),
        String(bucket.policy.burst),
        String(refillPerMs(bucket.policy)),
        String(bucket.policy.cost),
        String(ttlMs(bucket.policy)),
      );
    }

    const raw = await this.client.eval(TOKEN_BUCKET_SCRIPT, {
      keys,
      arguments: args,
    });
    const parsed =
      typeof raw === 'string'
        ? (JSON.parse(raw) as {
            allowed: boolean;
            buckets: RateLimitBucketResult[];
          })
        : (raw as { allowed: boolean; buckets: RateLimitBucketResult[] });

    return parsed.buckets;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }
}

function refillPerMs(policy: RateLimitPolicy): number {
  return policy.limit / policy.windowMs;
}

function resetMs(policy: RateLimitPolicy, tokens: number): number {
  return Math.ceil((policy.burst - tokens) / refillPerMs(policy));
}

function ttlMs(policy: RateLimitPolicy): number {
  return Math.max(
    1_000,
    Math.ceil(policy.burst / refillPerMs(policy)) + 1_000,
  );
}
