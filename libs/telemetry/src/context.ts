import { AsyncLocalStorage } from 'node:async_hooks';
import { context, propagation, trace } from '@opentelemetry/api';

export interface AuthenticatedParticipant {
  clientId: string;
  keyId: string;
}

export interface RequestContext {
  requestId: string;
  correlationId: string;
  traceId?: string;
  spanId?: string;
  participant?: AuthenticatedParticipant;
  paymentId?: string;
  attemptId?: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    requestContext?: RequestContext;
    participant?: AuthenticatedParticipant;
  }
}

const storage = new AsyncLocalStorage<RequestContext>();

export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

export function runWithRequestContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function updateRequestContext(patch: Partial<RequestContext>): void {
  const current = storage.getStore();

  if (current) {
    Object.assign(current, patch);
  }
}

export function setParticipant(participant: AuthenticatedParticipant): void {
  updateRequestContext({ participant });
}

export function setPaymentId(paymentId: string): void {
  updateRequestContext({ paymentId });
}

export function setAttemptId(attemptId: string): void {
  updateRequestContext({ attemptId });
}

export function activeTraceIds(): { traceId?: string; spanId?: string } {
  const span = trace.getSpan(context.active());
  const spanContext = span?.spanContext();

  if (!spanContext) {
    return {};
  }

  return { traceId: spanContext.traceId, spanId: spanContext.spanId };
}

export function baggageEntries(ctx: RequestContext): Record<string, string> {
  return {
    request_id: ctx.requestId,
    correlation_id: ctx.correlationId,
  };
}

export function contextFromBaggage(): Partial<RequestContext> {
  const baggage = propagation.getBaggage(context.active());
  const requestId = baggage?.getEntry('request_id')?.value;
  const correlationId = baggage?.getEntry('correlation_id')?.value;
  const paymentId = baggage?.getEntry('payment_id')?.value;
  const attemptId = baggage?.getEntry('attempt_id')?.value;

  return {
    ...(requestId ? { requestId } : {}),
    ...(correlationId ? { correlationId } : {}),
    ...(paymentId ? { paymentId } : {}),
    ...(attemptId ? { attemptId } : {}),
  };
}
