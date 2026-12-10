import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  SIGNING_KEY_REVOCATION_CHANNEL,
  parseSigningKeyRevokedEvent,
  signingKeyEventRedisUrl,
} from '@app/signing-key-events';
import { createClient } from 'redis';
import { SigningKeyResolver } from './signing-key.types.js';

export interface SigningKeyInvalidationRedisClient {
  connect(): Promise<unknown>;
  subscribe(
    channel: string,
    listener: (message: string) => void,
  ): Promise<unknown>;
  quit(): Promise<unknown>;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'ready', listener: () => void): unknown;
}

export interface SigningKeyInvalidationSubscriberConfig {
  redisUrl?: string;
}

@Injectable()
export class SigningKeyInvalidationSubscriber
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SigningKeyInvalidationSubscriber.name);
  private subscribed = false;
  private subscribing?: Promise<void>;

  constructor(
    private readonly resolver: SigningKeyResolver,
    private readonly client?: SigningKeyInvalidationRedisClient,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.client) {
      this.logger.log(
        'Signing-key invalidation is disabled; relying on cache TTL',
      );
      return;
    }

    this.client.on('error', (error) => {
      this.logger.warn(`Signing-key invalidation Redis error: ${error.message}`);
    });
    this.client.on('ready', () => this.onReady());

    try {
      await this.client.connect();
      await this.subscribe();
    } catch (error) {
      this.logger.warn(
        `Signing-key invalidation unavailable; relying on cache TTL: ${errorMessage(error)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) {
      return;
    }

    try {
      await this.client.quit();
    } catch (error) {
      this.logger.warn(
        `Failed to close signing-key invalidation Redis client: ${errorMessage(error)}`,
      );
    }
  }

  private onReady(): void {
    this.resolver.clear();
    this.logger.warn(
      'Signing-key invalidation Redis is ready; cleared signing-key cache',
    );

    if (!this.subscribed) {
      void this.subscribe();
    }
  }

  private async subscribe(): Promise<void> {
    if (!this.client || this.subscribed) {
      return;
    }

    if (this.subscribing) {
      return this.subscribing;
    }

    this.subscribing = this.client
      .subscribe(SIGNING_KEY_REVOCATION_CHANNEL, (message) =>
        this.handleMessage(message),
      )
      .then(() => {
        this.subscribed = true;
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Signing-key invalidation subscribe failed; relying on cache TTL: ${errorMessage(error)}`,
        );
      })
      .finally(() => {
        this.subscribing = undefined;
      });

    return this.subscribing;
  }

  private handleMessage(raw: string): void {
    const event = parseSigningKeyRevokedEvent(raw);

    if (!event) {
      this.logger.warn('Ignoring invalid signing-key revocation event');
      return;
    }

    this.resolver.invalidate(event.clientId, event.keyId);
  }
}

export function createSigningKeyInvalidationSubscriber(
  resolver: SigningKeyResolver,
  config: SigningKeyInvalidationSubscriberConfig = {},
): SigningKeyInvalidationSubscriber {
  const redisUrl = config.redisUrl ?? signingKeyEventRedisUrl();
  const client = redisUrl ? createRedisClient(redisUrl) : undefined;

  return new SigningKeyInvalidationSubscriber(resolver, client);
}

function createRedisClient(
  url: string,
): SigningKeyInvalidationRedisClient {
  return createClient({ url });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
