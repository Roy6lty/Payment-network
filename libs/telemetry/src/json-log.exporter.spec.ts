import { ExportResultCode } from '@opentelemetry/core';
import type { ReadableLogRecord } from '@opentelemetry/sdk-logs';
import { JsonLogExporter } from './json-log.exporter.js';

function record(overrides: Partial<ReadableLogRecord> = {}): ReadableLogRecord {
  return {
    hrTime: [1_700_000_000, 500_000_000],
    severityText: 'INFO',
    severityNumber: 9,
    body: 'POST /v1/payment-intents 201',
    eventName: 'http.request.completed',
    resource: {
      attributes: {
        'service.name': 'api-gateway',
        'service.version': 'abc123',
        'deployment.environment.name': 'production',
      },
    },
    attributes: {},
    spanContext: {
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      spanId: '00f067aa0ba902b7',
      traceFlags: 1,
    },
    ...overrides,
  } as ReadableLogRecord;
}

function exportRecord(recordToExport: ReadableLogRecord): Record<string, unknown> {
  const writes: string[] = [];
  const exporter = new JsonLogExporter((line) => writes.push(line));
  let code: number | undefined;

  exporter.export([recordToExport], (result) => {
    code = result.code;
  });

  expect(code).toBe(ExportResultCode.SUCCESS);
  return JSON.parse(writes[0]) as Record<string, unknown>;
}

describe('JsonLogExporter', () => {
  it('maps OTel log records to the v1 contract shape', () => {
    const output = exportRecord(
      record({
        attributes: {
          schema_version: '1.0.0',
          request_id: '33333333-3333-4333-8333-333333333333',
          correlation_id: '44444444-4444-4444-8444-444444444444',
          trace_id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          span_id: 'bbbbbbbbbbbbbbbb',
          'http.request.method': 'POST',
          'http.response.status_code': 201,
        },
      }),
    );

    expect(output).toMatchObject({
      timestamp: '2023-11-14T22:13:20.500Z',
      severity_text: 'INFO',
      severity_number: 9,
      event_name: 'http.request.completed',
      schema_version: '1.0.0',
      service_name: 'api-gateway',
      service_version: 'abc123',
      deployment_environment: 'production',
      trace_id: '4bf92f3577b34da6a3ce929d0e0e4736',
      span_id: '00f067aa0ba902b7',
      request_id: '33333333-3333-4333-8333-333333333333',
      correlation_id: '44444444-4444-4444-8444-444444444444',
    });
    expect(output.attributes).toEqual({
      'http.request.method': 'POST',
      'http.response.status_code': 201,
    });
  });

  it('falls back to attribute trace IDs and default schema version', () => {
    const output = exportRecord(
      record({
        spanContext: undefined,
        attributes: {
          trace_id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          span_id: 'bbbbbbbbbbbbbbbb',
        },
      }),
    );

    expect(output.trace_id).toBe('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(output.span_id).toBe('bbbbbbbbbbbbbbbb');
    expect(output.schema_version).toBe('1.0.0');
  });
});
