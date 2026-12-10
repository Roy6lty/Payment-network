import {
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminTokenGuard } from './admin-token.guard.js';
import { SigningKeyEventPublisher } from './signing-key-event.publisher.js';
import { SigningKeyStore } from './signing-key.store.js';
import type { SigningKeyRecord } from './signing-key.types.js';

@Controller()
@UseGuards(AdminTokenGuard)
export class SigningKeyRevocationController {
  constructor(
    private readonly signingKeyStore: SigningKeyStore,
    private readonly publisher: SigningKeyEventPublisher,
  ) {}

  @Post('signing-keys/:clientId/:keyId/revoke')
  @HttpCode(HttpStatus.OK)
  async revokeSigningKey(
    @Param('clientId') clientId: string,
    @Param('keyId') keyId: string,
  ): Promise<SigningKeyRecord> {
    const record = this.signingKeyStore.revoke(clientId, keyId);

    if (!record) {
      throw new NotFoundException('Signing key not found');
    }

    await this.publisher.publishRevoked(record);
    return record;
  }
}
