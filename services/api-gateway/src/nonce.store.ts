import { Injectable, type OnModuleDestroy } from '@nestjs/common';

export interface RedisClientLike {
  connect(): Promise<unknown>;
  set(
    key: string,
    value: string,
    options: { NX: true; PX: number },
  ): Promise<string | null>;
  quit(): Promise<unknown>;
}

export abstract class NonceStore {
  abstract consume(
    clientId: string,
    nonce: string,
    ttlMs: number,
  ): Promise<boolean>;
}

@Injectable()
export class InMemoryNonceStore extends NonceStore implements OnModuleDestroy {
  private readonly entries = new Map<string, number>();
  private readonly sweeper = setInterval(() => this.sweep(), 60_000);

  constructor() {
    super();
    this.sweeper.unref();
  }

  async consume(
    clientId: string,
    nonce: string,
    ttlMs: number,
  ): Promise<boolean> {
    const key = `${clientId}:${nonce}`;
    const now = Date.now();
    const expiresAt = this.entries.get(key);

    if (expiresAt !== undefined && expiresAt > now) {
      return false;
    }

    this.entries.set(key, now + ttlMs);
    return true;
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  private sweep(): void {
    const now = Date.now();

    for (const [key, expiresAt] of this.entries) {
      if (expiresAt <= now) {
        this.entries.delete(key);
      }
    }
  }
}

@Injectable()
export class RedisNonceStore extends NonceStore implements OnModuleDestroy {
  constructor(private readonly client: RedisClientLike) {
    super();
  }

  async consume(
    clientId: string,
    nonce: string,
    ttlMs: number,
  ): Promise<boolean> {
    const ttl = Number.isFinite(ttlMs) && ttlMs > 0 ? Math.floor(ttlMs) : 1;
    const result = await this.client.set(
      `nonce:${JSON.stringify([clientId, nonce])}`,
      '1',
      {
        NX: true,
        PX: ttl,
      },
    );

    return result === 'OK';
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }
}
