import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

export const DEFAULT_REQUEST_BODY_LIMIT = '16kb';

export function configureHttp(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;

  expressApp.useBodyParser('json', {
    limit: process.env.REQUEST_BODY_LIMIT ?? DEFAULT_REQUEST_BODY_LIMIT,
  });
}
