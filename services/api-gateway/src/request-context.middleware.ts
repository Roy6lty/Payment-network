import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { RequestContext } from './request-context.types.js';

declare module 'express-serve-static-core' {
  interface Request {
    requestContext?: RequestContext;
  }
}

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class RequestContextMiddleware {
  use(request: Request, response: Response, next: NextFunction): void {
    const requestId = this.validId(request.header('x-request-id')) ?? randomUUID();
    const correlationId =
      this.validId(request.header('x-correlation-id')) ?? requestId;

    const context: RequestContext = { requestId, correlationId };
    request.requestContext = context;

    response.setHeader('x-request-id', requestId);
    response.setHeader('x-correlation-id', correlationId);

    next();
  }

  private validId(value: string | undefined): string | undefined {
    return value && UUID_V4.test(value) ? value : undefined;
  }
}
