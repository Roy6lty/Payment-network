import {
  Controller,
  Get,
  Headers,
  HttpStatus,
  Param,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { createHash } from 'node:crypto';
import { SigningKeyStore } from './signing-key.store.js';
import type { SigningKeyRecord } from './signing-key.types.js';

const CACHE_MAX_AGE_SECONDS = 30;

@Controller()
export class AppController {
  constructor(private readonly signingKeyStore: SigningKeyStore) {}

  @Get('health')
  getHealth() {
    return { service: 'identity-service', status: 'ok' };
  }

  @Get('signing-keys/:clientId/:keyId')
  getSigningKey(
    @Param('clientId') clientId: string,
    @Param('keyId') keyId: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() response: Response,
  ): void {
    const record = this.signingKeyStore.get(clientId, keyId);

    if (!record) {
      response.setHeader('Cache-Control', 'no-store');
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        message: 'Signing key not found',
        error: 'Not Found',
      });
      return;
    }

    const etag = this.etagFor(record);
    response.setHeader('ETag', etag);
    response.setHeader(
      'Cache-Control',
      `public, max-age=${CACHE_MAX_AGE_SECONDS}`,
    );

    if (matchesEtag(ifNoneMatch, etag)) {
      response.status(HttpStatus.NOT_MODIFIED).end();
      return;
    }

    response.status(HttpStatus.OK).json(record);
  }

  private etagFor(record: SigningKeyRecord): string {
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          record.clientId,
          record.keyId,
          record.algorithm,
          record.publicKey,
          record.status,
          record.validFrom ?? null,
          record.validTo ?? null,
        ]),
      )
      .digest('base64url');

    return `"${hash}"`;
  }
}

function matchesEtag(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) {
    return false;
  }

  return ifNoneMatch
    .split(',')
    .map((value) => value.trim())
    .some((value) => value === etag || value === `W/${etag}`);
}
