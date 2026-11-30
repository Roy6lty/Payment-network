import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { AuthorizationCallbackRequest } from './authorization-session.types.js';

@Injectable()
export class PaymentServiceClient {
  async recordAuthorization(
    input: AuthorizationCallbackRequest,
  ): Promise<void> {
    let response: globalThis.Response;

    try {
      response = await fetch(
        `${process.env.PAYMENT_SERVICE_URL ?? 'http://localhost:3003'}/payment-intents/${encodeURIComponent(input.paymentId)}/authorization-callback`,
        {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
          },
          body: JSON.stringify(input),
        },
      );
    } catch {
      throw new BadGatewayException('Payment service is unavailable');
    }

    if (!response.ok) {
      const body = (await response.json().catch(() => undefined)) as
        | { message?: string | string[] }
        | undefined;
      const status =
        response.status >= HttpStatus.BAD_REQUEST &&
        response.status < HttpStatus.INTERNAL_SERVER_ERROR
          ? response.status
          : HttpStatus.BAD_GATEWAY;

      throw new HttpException(
        body ?? 'Payment service rejected the authorization callback',
        status,
      );
    }
  }
}
