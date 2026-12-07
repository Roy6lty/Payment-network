import { logs } from '@opentelemetry/api';
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from '@opentelemetry/sdk-logs';
import type { NextFunction, Request, Response } from 'express';
import { resetTelemetryLogger } from './logger.js';
import { TelemetryMiddleware } from './middleware.js';

describe('TelemetryMiddleware', () => {
  let provider: LoggerProvider;
  let exporter: InMemoryLogRecordExporter;

  beforeEach(() => {
    exporter = new InMemoryLogRecordExporter();
    provider = new LoggerProvider({
      processors: [new SimpleLogRecordProcessor({ exporter })],
    });
    logs.setGlobalLoggerProvider(provider);
    resetTelemetryLogger();
  });

  afterEach(async () => {
    await provider.shutdown();
    logs.disable();
  });

  it('correlates the completion log with request, trace, and participant IDs', () => {
    const finishListeners: Array<() => void> = [];
    const headers: Record<string, string> = {
      'x-request-id': '11111111-1111-4111-8111-111111111111',
      'x-correlation-id': '22222222-2222-4222-8222-222222222222',
    };
    const request = {
      header: (name: string) => headers[name],
      method: 'POST',
      originalUrl: '/v1/payment-intents?token=secret',
      path: '/v1/payment-intents',
    } as unknown as Request;
    const setHeader = vi.fn();
    const response = {
      statusCode: 201,
      setHeader,
      getHeader: () => '42',
      on: (event: string, listener: () => void) => {
        if (event === 'finish') {
          finishListeners.push(listener);
        }
      },
    } as unknown as Response;

    const next: NextFunction = () => {
      request.requestContext!.participant = {
        clientId: 'biz_1',
        keyId: 'key_1',
      };
    };

    new TelemetryMiddleware().use(request, response, next);

    expect(setHeader).toHaveBeenCalledWith(
      'x-request-id',
      '11111111-1111-4111-8111-111111111111',
    );

    finishListeners.forEach((listener) => listener());

    const record = exporter.getFinishedLogRecords()[0];
    expect(record.eventName).toBe('http.request.completed');
    expect(record.attributes).toMatchObject({
      request_id: '11111111-1111-4111-8111-111111111111',
      correlation_id: '22222222-2222-4222-8222-222222222222',
      participant_id: 'biz_1',
      key_id: 'key_1',
      'http.request.method': 'POST',
      'url.path': '/v1/payment-intents',
      'http.response.status_code': 201,
      'http.response.body.size': 42,
      outcome: 'success',
    });
    expect(record.attributes?.['url.path']).not.toContain('secret');
  });
});
