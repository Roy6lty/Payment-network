import { ExportResultCode, type ExportResult } from '@opentelemetry/core';
import type {
  LogRecordExporter,
  ReadableLogRecord,
} from '@opentelemetry/sdk-logs';

export class JsonLogExporter implements LogRecordExporter {
  constructor(
    private readonly write: (line: string) => void = (line) => {
      process.stdout.write(line);
    },
  ) {}

  export(
    records: ReadableLogRecord[],
    resultCallback: (result: ExportResult) => void,
  ): void {
    try {
      for (const record of records) {
        this.write(`${JSON.stringify(toJson(record))}\n`);
      }

      resultCallback({ code: ExportResultCode.SUCCESS });
    } catch (error) {
      resultCallback({
        code: ExportResultCode.FAILED,
        error: error instanceof Error ? error : new Error(String(error)),
      });
    }
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }
}

function toJson(record: ReadableLogRecord): Record<string, unknown> {
  const resource = record.resource.attributes;
  const {
    request_id,
    correlation_id,
    schema_version,
    trace_id,
    span_id,
    ...attributes
  } = record.attributes ?? {};

  return {
    timestamp: hrTimeToIsoString(record.hrTime),
    severity_text: record.severityText,
    severity_number: record.severityNumber,
    body: record.body,
    event_name: record.eventName,
    schema_version: schema_version ?? '1.0.0',
    service_name: resource['service.name'],
    service_version: resource['service.version'],
    deployment_environment: resource['deployment.environment.name'],
    trace_id: record.spanContext?.traceId ?? trace_id,
    span_id: record.spanContext?.spanId ?? span_id,
    request_id,
    correlation_id,
    attributes,
  };
}

function hrTimeToIsoString(hrTime: [number, number]): string {
  const [seconds, nanoseconds] = hrTime;

  return new Date(seconds * 1000 + nanoseconds / 1_000_000).toISOString();
}
