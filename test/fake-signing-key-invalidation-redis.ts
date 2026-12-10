import type { SigningKeyInvalidationRedisClient } from '../services/api-gateway/src/signing-key-invalidation.subscriber.js';

export class FakeSigningKeyInvalidationRedis
  implements SigningKeyInvalidationRedisClient
{
  readonly listeners = new Map<string, (...args: never[]) => void>();
  readonly connect = vi.fn(async () => undefined);
  readonly subscribe = vi.fn(
    async (channel: string, listener: (message: string) => void) => {
      this.channel = channel;
      this.messageListener = listener;
    },
  );
  readonly publish = vi.fn(async (channel: string, message: string) => {
    this.channel = channel;
    this.messageListener?.(message);
    return 1;
  });
  readonly quit = vi.fn(async () => undefined);

  channel?: string;
  messageListener?: (message: string) => void;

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

  emitMessage(message: string): void {
    this.messageListener?.(message);
  }
}
