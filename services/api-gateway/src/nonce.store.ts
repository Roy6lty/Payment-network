import { Injectable, type OnModuleDestroy } from '@nestjs/common';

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
