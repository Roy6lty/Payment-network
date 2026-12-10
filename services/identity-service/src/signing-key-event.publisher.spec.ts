import {
  SIGNING_KEY_REVOCATION_CHANNEL,
  SIGNING_KEY_REVOCATION_EVENT,
  SIGNING_KEY_REVOCATION_VERSION,
} from '@app/signing-key-events';
import {
  SigningKeyEventPublisher,
  createSigningKeyEventPublisher,
  type SigningKeyEventRedisClient,
} from './signing-key-event.publisher.js';

class FakePublisherRedis implements SigningKeyEventRedisClient {
  readonly listeners = new Map<string, (...args: never[]) => void>();
  readonly connect = vi.fn(async () => undefined);
  readonly publish = vi.fn(async () => 1);
  readonly quit = vi.fn(async () => undefined);

  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'ready', listener: () => void): unknown;
  on(
    event: 'error' | 'ready',
    listener: ((error: Error) => void) | (() => void),
  ): unknown {
    this.listeners.set(event, listener as (...args: never[]) => void);
    return this;
  }

  emitReady(): void {
    this.listeners.get('ready')?.();
  }
}

const record = { clientId: 'biz_publisher', keyId: 'key_publisher' };

describe('SigningKeyEventPublisher', () => {
  it('publishes a versioned revocation event', async () => {
    const redis = new FakePublisherRedis();
    const publisher = new SigningKeyEventPublisher(redis);

    await publisher.onModuleInit();
    await expect(publisher.publishRevoked(record)).resolves.toBe(true);

    expect(redis.publish).toHaveBeenCalledTimes(1);
    const [channel, raw] = redis.publish.mock.calls[0];
    const event = JSON.parse(raw as string) as Record<string, unknown>;

    expect(channel).toBe(SIGNING_KEY_REVOCATION_CHANNEL);
    expect(event).toEqual({
      version: SIGNING_KEY_REVOCATION_VERSION,
      event: SIGNING_KEY_REVOCATION_EVENT,
      clientId: record.clientId,
      keyId: record.keyId,
      revokedAt: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(event.revokedAt as string))).toBe(false);
  });

  it('returns false and keeps the TTL fallback when publishing fails', async () => {
    const redis = new FakePublisherRedis();
    redis.publish.mockRejectedValueOnce(new Error('redis down'));
    const publisher = new SigningKeyEventPublisher(redis);

    await publisher.onModuleInit();

    await expect(publisher.publishRevoked(record)).resolves.toBe(false);
  });

  it('publishes after Redis becomes ready following a failed connect', async () => {
    const redis = new FakePublisherRedis();
    redis.connect.mockRejectedValueOnce(new Error('redis down'));
    const publisher = new SigningKeyEventPublisher(redis);

    await publisher.onModuleInit();
    await expect(publisher.publishRevoked(record)).resolves.toBe(false);

    redis.emitReady();

    await expect(publisher.publishRevoked(record)).resolves.toBe(true);
  });

  it('stays disabled when Redis is not configured', async () => {
    const publisher = createSigningKeyEventPublisher({ redisUrl: '' });

    await publisher.onModuleInit();

    await expect(publisher.publishRevoked(record)).resolves.toBe(false);
  });

  it('quits Redis on shutdown', async () => {
    const redis = new FakePublisherRedis();
    const publisher = new SigningKeyEventPublisher(redis);

    await publisher.onModuleInit();
    await publisher.onModuleDestroy();

    expect(redis.quit).toHaveBeenCalledTimes(1);
  });

  it('quits Redis even when startup connect failed', async () => {
    const redis = new FakePublisherRedis();
    redis.connect.mockRejectedValueOnce(new Error('redis down'));
    const publisher = new SigningKeyEventPublisher(redis);

    await publisher.onModuleInit();
    await publisher.onModuleDestroy();

    expect(redis.quit).toHaveBeenCalledTimes(1);
  });
});
