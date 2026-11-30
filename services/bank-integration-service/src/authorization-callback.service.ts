import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  AuthorizationCallbackAcknowledgement,
  AuthorizationCallbackRequest,
} from './authorization-session.types.js';
import { PaymentServiceClient } from './payment-service.client.js';

@Injectable()
export class AuthorizationCallbackService {
  constructor(private readonly paymentServiceClient: PaymentServiceClient) {}

  async handle(
    input: AuthorizationCallbackRequest,
  ): Promise<AuthorizationCallbackAcknowledgement> {
    this.validate(input);
    await this.paymentServiceClient.recordAuthorization(input);
    return { accepted: true };
  }

  private validate(input: AuthorizationCallbackRequest): void {
    if (!input || typeof input !== 'object') {
      throw new BadRequestException('Authorization callback body is required');
    }

    if (!this.isRequiredString(input.paymentId)) {
      throw new BadRequestException('paymentId is required');
    }

    if (!this.isRequiredString(input.sessionId)) {
      throw new BadRequestException('sessionId is required');
    }

    if (input.status !== 'AUTHORIZED' && input.status !== 'DECLINED') {
      throw new BadRequestException(
        'status must be AUTHORIZED or DECLINED',
      );
    }

    if (!this.isRequiredString(input.authorizationReference)) {
      throw new BadRequestException('authorizationReference is required');
    }

    if (
      input.declineCode !== undefined &&
      typeof input.declineCode !== 'string'
    ) {
      throw new BadRequestException('declineCode must be a string');
    }

    if (
      typeof input.bankTimestamp !== 'string' ||
      Number.isNaN(new Date(input.bankTimestamp).getTime())
    ) {
      throw new BadRequestException('bankTimestamp must be an ISO timestamp');
    }
  }

  private isRequiredString(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
  }
}
