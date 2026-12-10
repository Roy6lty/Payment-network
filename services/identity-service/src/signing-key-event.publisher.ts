import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  SIGNING_KEY_REVOCATION_CHANNEL,
  buildSigningKeyRevokedEvent,
  signingKeyEventRedisUrl,
  type SigningKeyRef,
} from '@app/signing-key-events';
import { createClient } from 'redis';

export interface SigningKeyEventRedisClient {
  connect(): Promise<unknown>;
  publish(channel: string, message: string): Promise<unknown>;
  quit(): Promise<unknown>;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'ready', listener: () => void): unknown;
}

export interface SigningKeyEventPublisherConfig {
  redisUrl?: string;
}

@Injectable()
export class SigningKeyEventPublisher
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SigningKeyEventPublisher.name);
  private connected = false;

  constructor(private readonly client?: SigningKeyEventRedisClient) {}

  async onModuleInit(): Promise<void> {
    if (!this.client) {
      this.logger.log(
        'Signing-key event publishing is disabled; relying on cache TTL',
      );
      return;
    }

    this.client.on('error', (error) => {
      this.logger.warn(`Signing-key event Redis error: ${error.message}`);
    });
    this.client.on('ready', () => {
      this.connected = true;
    });

    try {
      await this.client.connect();
      this.connected = true;
    } catch (error) {
      this.logger.warn(
        `Signing-key event publishing unavailable; relying on cache TTL: ${errorMessage(error)}`,
      );
    }
  }

  async publishRevoked(record: SigningKeyRef): Promise<boolean> {
    if (!this.client || !this.connected) {
      return false;
    }

    try {
      await this.client.publish(
        SIGNING_KEY_REVOCATION_CHANNEL,
        JSON.stringify(buildSigningKeyRevokedEvent(record)),
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `Failed to publish signing-key revocation event: ${errorMessage(error)}`,
      );
      return false;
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
        `Failed to close signing-key event Redis client: ${errorMessage(error)}`,
      );
    }
  }
}

export function createSigningKeyEventPublisher(
  config: SigningKeyEventPublisherConfig = {},
): SigningKeyEventPublisher {
  const redisUrl = config.redisUrl ?? signingKeyEventRedisUrl();
  const client = redisUrl ? createRedisClient(redisUrl) : undefined;

  return new SigningKeyEventPublisher(client);
}

function createRedisClient(url: string): SigningKeyEventRedisClient {
  return createClient({ url });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
