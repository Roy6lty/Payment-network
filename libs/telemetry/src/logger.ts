import type { LoggerService } from '@nestjs/common';
import {
  context,
  logs,
  SeverityNumber,
  type Attributes,
  type Logger as OtelLogger,
} from '@opentelemetry/api';
import {
  activeTraceIds,
  contextFromBaggage,
  getRequestContext,
  type RequestContext,
} from './context.js';
import { redact } from './redact.js';

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

const SEVERITY_NUMBER: Record<LogLevel, SeverityNumber> = {
  trace: SeverityNumber.TRACE,
  debug: SeverityNumber.DEBUG,
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
  fatal: SeverityNumber.FATAL,
};

const SEVERITY_TEXT: Record<LogLevel, string> = {
  trace: 'TRACE',
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARN',
  error: 'ERROR',
  fatal: 'FATAL',
};

const SCHEMA_VERSION = '1.0.0';

export interface TelemetryEvent {
  event: string;
  attributes?: Record<string, unknown>;
}

interface NormalizedEvent {
  body: string;
  eventName?: string;
  attributes: Record<string, unknown>;
}

export interface TelemetryLoggerOptions {
  name?: string;
  version?: string;
  logger?: OtelLogger;
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  trace: 1,
  debug: 5,
  info: 9,
  warn: 13,
  error: 17,
  fatal: 21,
};

export class TelemetryLogger implements LoggerService {
  private readonly otelLogger: OtelLogger;
  private readonly minimumLevel: number;

  constructor(options: TelemetryLoggerOptions = {}) {
    this.otelLogger =
      options.logger ??
      logs.getLogger(
        options.name ?? process.env.OTEL_SERVICE_NAME ?? 'application',
        options.version ?? process.env.APP_VERSION,
      );
    this.minimumLevel = LEVEL_ORDER[levelFromEnv()];
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('info', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('trace', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('fatal', message, optionalParams);
  }

  emitEvent(
    event: string,
    attributes: Record<string, unknown> = {},
    level: LogLevel = 'info',
  ): void {
    this.emit(level, { event, attributes }, []);
  }

  private emit(
    level: LogLevel,
    message: unknown,
    optionalParams: unknown[],
  ): void {
    if (LEVEL_ORDER[level] < this.minimumLevel) {
      return;
    }

    const normalized = normalizeEvent(message, optionalParams);
    const attributes = redact({
      ...contextAttributes(getRequestContext()),
      ...normalized.attributes,
      schema_version: SCHEMA_VERSION,
    });

    try {
      this.otelLogger.emit({
        eventName: normalized.eventName,
        severityNumber: SEVERITY_NUMBER[level],
        severityText: SEVERITY_TEXT[level],
        body: normalized.body,
        attributes: attributes as Attributes,
        context: context.active(),
      });
    } catch {
      // Logging must never break request handling.
    }
  }
}

function normalizeEvent(
  message: unknown,
  optionalParams: unknown[],
): NormalizedEvent {
  const attributes: Record<string, unknown> = {};
  const strings = optionalParams.filter(
    (param): param is string => typeof param === 'string',
  );

  if (isTelemetryEvent(message)) {
    Object.assign(attributes, message.attributes ?? {});
    return {
      body: message.event,
      eventName: message.event,
      attributes,
    };
  }

  if (message instanceof Error) {
    attributes['error.type'] = message.name;
    attributes['error.message'] = message.message;

    if (message.stack) {
      attributes['error.stack'] = message.stack;
    }

    const code = (message as { code?: unknown }).code;

    if (code !== undefined) {
      attributes['error.code'] =
        typeof code === 'string' || typeof code === 'number'
          ? String(code)
          : safeStringify(code);
    }

    if (strings.length > 0) {
      attributes.context = strings[strings.length - 1];
    }

    return { body: message.message, eventName: 'application.error', attributes };
  }

  if (message && typeof message === 'object') {
    Object.assign(attributes, message);
    return {
      body: safeStringify(message),
      eventName: 'application.log',
      attributes,
    };
  }

  if (strings.length > 0) {
    attributes.context = strings[strings.length - 1];
  }

  const extra = optionalParams.find(
    (param) => param && typeof param === 'object' && !(param instanceof Error),
  );

  if (extra) {
    Object.assign(attributes, extra);
  }

  return { body: String(message), eventName: 'application.log', attributes };
}

function isTelemetryEvent(value: unknown): value is TelemetryEvent {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'event' in value &&
      typeof (value as TelemetryEvent).event === 'string',
  );
}

function contextAttributes(
  requestContext: RequestContext | undefined,
): Record<string, unknown> {
  const fallback = contextFromBaggage();
  const ctx = { ...fallback, ...requestContext };
  const traceIds = activeTraceIds();
  const attributes: Record<string, unknown> = {
    ...(ctx.requestId ? { request_id: ctx.requestId } : {}),
    ...(ctx.correlationId ? { correlation_id: ctx.correlationId } : {}),
    ...(ctx.traceId ?? traceIds.traceId
      ? { trace_id: ctx.traceId ?? traceIds.traceId }
      : {}),
    ...(ctx.spanId ?? traceIds.spanId
      ? { span_id: ctx.spanId ?? traceIds.spanId }
      : {}),
    ...(ctx.participant?.clientId
      ? { participant_id: ctx.participant.clientId }
      : {}),
    ...(ctx.participant?.keyId ? { key_id: ctx.participant.keyId } : {}),
    ...(ctx.paymentId ? { payment_id: ctx.paymentId } : {}),
    ...(ctx.attemptId ? { attempt_id: ctx.attemptId } : {}),
  };

  return attributes;
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function levelFromEnv(): LogLevel {
  const value = process.env.LOG_LEVEL?.toLowerCase();

  return value && value in LEVEL_ORDER ? (value as LogLevel) : 'info';
}

let defaultLogger: TelemetryLogger | undefined;

export function getTelemetryLogger(): TelemetryLogger {
  defaultLogger ??= new TelemetryLogger();
  return defaultLogger;
}

export function resetTelemetryLogger(): void {
  defaultLogger = undefined;
}
