import { Logger } from '@nestjs/common';
import { createClient } from 'redis';
import {
  InMemoryRateLimitStore,
  RateLimitStore,
  RedisRateLimitStore,
  type RateLimitRedisClientLike,
} from './rate-limit.store.js';

const logger = new Logger('RateLimitStore');
const VALID_MODES = new Set(['memory', 'redis']);

export interface RateLimitStoreConfig {
  mode?: string;
  redisUrl?: string;
  nodeEnv?: string;
  createRedisClient?: (url: string) => RateLimitRedisClientLike;
}

export async function createRateLimitStore(
  config: RateLimitStoreConfig = {},
): Promise<RateLimitStore> {
  const nodeEnv = config.nodeEnv ?? process.env.NODE_ENV;
  const mode = (
    config.mode ??
    process.env.RATE_LIMIT_STORE ??
    process.env.NONCE_STORE ??
    ''
  )
    .trim()
    .toLowerCase();
  const redisUrl = config.redisUrl ?? process.env.REDIS_URL;
  const isProduction = nodeEnv === 'production';

  if (mode === '') {
    throw new Error(
      'RATE_LIMIT_STORE is required; set it to "memory" or "redis"',
    );
  }

  if (!VALID_MODES.has(mode)) {
    throw new Error(
      `RATE_LIMIT_STORE must be "memory" or "redis", received "${mode}"`,
    );
  }

  if (mode === 'memory') {
    if (isProduction) {
      throw new Error(
        'RATE_LIMIT_STORE=memory is not allowed in production; configure Redis',
      );
    }

    if (nodeEnv !== 'test') {
      logger.warn(
        'Using in-memory rate limit store; limits are per gateway process. ' +
          'Set RATE_LIMIT_STORE=redis or NONCE_STORE=redis when running multiple replicas.',
      );
    }

    return new InMemoryRateLimitStore();
  }

  if (!redisUrl || redisUrl.trim() === '') {
    throw new Error('REDIS_URL is required when RATE_LIMIT_STORE=redis');
  }

  const client = (config.createRedisClient ?? createRedisClient)(redisUrl);

  try {
    await client.connect();
  } catch (error) {
    throw new Error('Unable to connect to Redis for rate limiting', {
      cause: error,
    });
  }

  return new RedisRateLimitStore(client);
}

function createRedisClient(url: string): RateLimitRedisClientLike {
  return createClient({ url }) as unknown as RateLimitRedisClientLike;
}
