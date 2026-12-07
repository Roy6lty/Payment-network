import { logs } from '@opentelemetry/api';
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from '@opentelemetry/sdk-logs';
import { runWithRequestContext } from './context.js';
import { TelemetryLogger, resetTelemetryLogger } from './logger.js';

describe('TelemetryLogger', () => {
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

  it('emits a structured event with request context', () => {
    const logger = new TelemetryLogger({ name: 'test-service' });

    runWithRequestContext(
      {
        requestId: '11111111-1111-4111-8111-111111111111',
        correlationId: '22222222-2222-4222-8222-222222222222',
        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
        spanId: '00f067aa0ba902b7',
        participant: { clientId: 'biz_1', keyId: 'key_1' },
        paymentId: 'pay_1',
      },
      () => {
        logger.emitEvent(
          'http.request.completed',
          {
            'http.request.method': 'POST',
            'http.response.status_code': 201,
          },
          'info',
        );
      },
    );

    const records = exporter.getFinishedLogRecords();
    expect(records).toHaveLength(1);

    const record = records[0];
    expect(record.eventName).toBe('http.request.completed');
    expect(record.severityText).toBe('INFO');
    expect(record.body).toBe('http.request.completed');
    expect(record.attributes).toMatchObject({
      request_id: '11111111-1111-4111-8111-111111111111',
      correlation_id: '22222222-2222-4222-8222-222222222222',
      trace_id: '4bf92f3577b34da6a3ce929d0e0e4736',
      span_id: '00f067aa0ba902b7',
      participant_id: 'biz_1',
      key_id: 'key_1',
      payment_id: 'pay_1',
      schema_version: '1.0.0',
      'http.request.method': 'POST',
      'http.response.status_code': 201,
    });
  });

  it('redacts signatures, nonces, bodies, and OTPs', () => {
    const logger = new TelemetryLogger({ name: 'test-service' });

    logger.emitEvent(
      'security.signature.rejected',
      {
        reason: 'invalid_signature',
        signature: 'super-secret-signature',
        'x-nonce': 'nonce-1',
        body: '{"amount":1000}',
        otp: '123456',
      },
      'warn',
    );

    const record = exporter.getFinishedLogRecords()[0];
    expect(record.attributes).toMatchObject({
      reason: 'invalid_signature',
      signature: '[REDACTED]',
      'x-nonce': '[REDACTED]',
      body: '[REDACTED]',
      otp: '[REDACTED]',
    });
  });

  it('serializes errors with type, message, and stack', () => {
    const logger = new TelemetryLogger({ name: 'test-service' });
    const error = new TypeError('downstream failed');

    logger.error(error);

    const record = exporter.getFinishedLogRecords()[0];
    expect(record.severityText).toBe('ERROR');
    expect(record.eventName).toBe('application.error');
    expect(record.attributes).toMatchObject({
      'error.type': 'TypeError',
      'error.message': 'downstream failed',
    });
    expect(record.attributes?.['error.stack']).toEqual(expect.any(String));
  });

  it('keeps the Nest context on plain logs', () => {
    const logger = new TelemetryLogger({ name: 'test-service' });

    logger.log('Nest application successfully started', 'NestFactory');

    const record = exporter.getFinishedLogRecords()[0];
    expect(record.eventName).toBe('application.log');
    expect(record.attributes).toMatchObject({ context: 'NestFactory' });
  });

  it('drops records below the configured level', () => {
    const previous = process.env.LOG_LEVEL;
    process.env.LOG_LEVEL = 'warn';
    const logger = new TelemetryLogger({ name: 'test-service' });

    try {
      logger.debug('ignored');
      logger.emitEvent('http.request.completed', {}, 'info');
      logger.warn('kept');

      const records = exporter.getFinishedLogRecords();
      expect(records).toHaveLength(1);
      expect(records[0].severityText).toBe('WARN');
      expect(records[0].eventName).toBe('application.log');
    } finally {
      if (previous === undefined) {
        delete process.env.LOG_LEVEL;
      } else {
        process.env.LOG_LEVEL = previous;
      }
    }
  });
});
