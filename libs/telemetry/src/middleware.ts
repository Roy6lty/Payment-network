import { randomUUID } from 'node:crypto';
import type { NestMiddleware } from '@nestjs/common';
import { context, propagation, trace } from '@opentelemetry/api';
import type { NextFunction, Request, Response } from 'express';
import {
  baggageEntries,
  contextFromBaggage,
  runWithRequestContext,
  type RequestContext,
} from './context.js';
import { getTelemetryLogger } from './logger.js';
import { sampleRateFromEnv, shouldSampleSuccess } from './sampling.js';

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class TelemetryMiddleware implements NestMiddleware {
  use(request: Request, response: Response, next: NextFunction): void {
    const startedAt = process.hrtime.bigint();
    const baggageContext = contextFromBaggage();
    const requestId =
      validId(request.header('x-request-id')) ??
      baggageContext.requestId ??
      randomUUID();
    const correlationId =
      validId(request.header('x-correlation-id')) ??
      baggageContext.correlationId ??
      requestId;
    const spanContext = trace.getSpan(context.active())?.spanContext();
    const requestContext: RequestContext = {
      requestId,
      correlationId,
      traceId: spanContext?.traceId,
      spanId: spanContext?.spanId,
      paymentId: baggageContext.paymentId,
      attemptId: baggageContext.attemptId,
    };

    request.requestContext = requestContext;
    response.setHeader('x-request-id', requestId);
    response.setHeader('x-correlation-id', correlationId);

    const span = trace.getSpan(context.active());
    span?.setAttributes({
      request_id: requestId,
      correlation_id: correlationId,
    });

    const baggage = propagation.createBaggage(
      Object.fromEntries(
        Object.entries(baggageEntries(requestContext)).map(([key, value]) => [
          key,
          { value },
        ]),
      ),
    );
    const withBaggage = propagation.setBaggage(context.active(), baggage);

    response.on('finish', () => {
      logRequestCompletion(request, response, requestContext, startedAt);
    });

    context.with(withBaggage, () => {
      runWithRequestContext(requestContext, () => next());
    });
  }
}

function validId(value: string | undefined): string | undefined {
  return value && UUID_V4.test(value) ? value : undefined;
}

function logRequestCompletion(
  request: Request,
  response: Response,
  requestContext: RequestContext,
  startedAt: bigint,
): void {
  const status = response.statusCode;
  const path = request.originalUrl.split('?')[0] ?? request.path;
  const isSuccess = status < 400;

  if (isSuccess && path === '/health') {
    return;
  }

  if (
    isSuccess &&
    !shouldSampleSuccess(
      requestContext.traceId ?? requestContext.requestId,
      sampleRateFromEnv(),
    )
  ) {
    return;
  }

  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
  const event =
    status >= 500
      ? 'http.request.failed'
      : status >= 400
        ? 'http.request.rejected'
        : 'http.request.completed';
  const durationMs =
    Number(process.hrtime.bigint() - startedAt) / 1_000_000;
  const contentLength = response.getHeader('content-length');

  getTelemetryLogger().emitEvent(
    event,
    {
      'http.request.method': request.method,
      'url.path': path,
      'http.response.status_code': status,
      'http.response.duration_ms': Number(durationMs.toFixed(2)),
      ...(contentLength !== undefined
        ? { 'http.response.body.size': Number(contentLength) }
        : {}),
      outcome: isSuccess
        ? 'success'
        : status >= 500
          ? 'server_error'
          : 'client_error',
      request_id: requestContext.requestId,
      correlation_id: requestContext.correlationId,
      ...(requestContext.traceId ? { trace_id: requestContext.traceId } : {}),
      ...(requestContext.spanId ? { span_id: requestContext.spanId } : {}),
      ...(requestContext.participant?.clientId
        ? { participant_id: requestContext.participant.clientId }
        : {}),
      ...(requestContext.participant?.keyId
        ? { key_id: requestContext.participant.keyId }
        : {}),
      ...(requestContext.paymentId
        ? { payment_id: requestContext.paymentId }
        : {}),
      ...(requestContext.attemptId
        ? { attempt_id: requestContext.attemptId }
        : {}),
    },
    level,
  );
}
