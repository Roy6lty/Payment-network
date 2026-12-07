import { Logger } from '@nestjs/common';
import { createClient } from 'redis';
import {
  InMemoryNonceStore,
  NonceStore,
  RedisNonceStore,
  type RedisClientLike,
} from './nonce.store.js';

const logger = new Logger('NonceStore');
const VALID_MODES = new Set(['memory', 'redis']);

export interface NonceStoreConfig {
  mode?: string;
  redisUrl?: string;
  nodeEnv?: string;
  createRedisClient?: (url: string) => RedisClientLike;
}

export async function createNonceStore(
  config: NonceStoreConfig = {},
): Promise<NonceStore> {
  const nodeEnv = config.nodeEnv ?? process.env.NODE_ENV;
  const mode = (config.mode ?? process.env.NONCE_STORE ?? '')
    .trim()
    .toLowerCase();
  const redisUrl = config.redisUrl ?? process.env.REDIS_URL;
  const isProduction = nodeEnv === 'production';

  if (mode === '') {
    throw new Error(
      'NONCE_STORE is required; set it to "memory" or "redis"',
    );
  }

  if (!VALID_MODES.has(mode)) {
    throw new Error(
      `NONCE_STORE must be "memory" or "redis", received "${mode}"`,
    );
  }

  if (mode === 'memory') {
    if (isProduction) {
      throw new Error(
        'NONCE_STORE=memory is not allowed in production; configure Redis',
      );
    }

    if (nodeEnv !== 'test') {
      logger.warn(
        'Using in-memory nonce store; replay protection is per gateway process. ' +
          'Set NONCE_STORE=redis and REDIS_URL when running multiple replicas.',
      );
    }

    return new InMemoryNonceStore();
  }

  if (!redisUrl || redisUrl.trim() === '') {
    throw new Error('REDIS_URL is required when NONCE_STORE=redis');
  }

  const client = (config.createRedisClient ?? createRedisClient)(redisUrl);

  try {
    await client.connect();
  } catch (error) {
    throw new Error('Unable to connect to Redis for nonce storage', {
      cause: error,
    });
  }

  return new RedisNonceStore(client);
}

function createRedisClient(url: string): RedisClientLike {
  return createClient({ url }) as unknown as RedisClientLike;
}
