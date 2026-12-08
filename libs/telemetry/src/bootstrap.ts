import { diag, DiagConsoleLogger, DiagLogLevel, logs } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  BatchLogRecordProcessor,
  SimpleLogRecordProcessor,
  type LogRecordProcessor,
} from '@opentelemetry/sdk-logs';
import {
  NodeSDK,
  type NodeSDKConfiguration,
} from '@opentelemetry/sdk-node';
import {
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
} from '@opentelemetry/sdk-trace';
import { JsonLogExporter } from './json-log.exporter.js';

export interface TelemetryConfig {
  serviceName?: string;
  serviceVersion?: string;
  environment?: string;
  endpoint?: string;
  tracesSampleRate?: number;
  logs?: boolean;
  traces?: boolean;
  metrics?: boolean;
  stdout?: boolean;
  stdoutWriter?: (line: string) => void;
  otlp?: boolean;
  enabled?: boolean;
}

const logLevelMap: Record<string, DiagLogLevel> = {
  DEBUG: DiagLogLevel.DEBUG,
  INFO: DiagLogLevel.INFO,
  WARN: DiagLogLevel.WARN,
  ERROR: DiagLogLevel.ERROR,
};

let sdk: NodeSDK | undefined;

export function startTelemetry(
  config: TelemetryConfig = {},
): NodeSDK | undefined {
  if (sdk) {
    return sdk;
  }

  // disable telemetry
  if (config.enabled === false || process.env.OTEL_SDK_DISABLED === 'true') {
    return undefined;
  }

  const configuredLevel = process.env.OTEL_DIAG_LEVEL?.toUpperCase();

  if (configuredLevel) {
    const logLevel = logLevelMap[configuredLevel] ?? DiagLogLevel.INFO;

    diag.setLogger(new DiagConsoleLogger(), logLevel);
  }
  const serviceName =
    config.serviceName ?? process.env.OTEL_SERVICE_NAME ?? 'unknown-service';
  const serviceVersion =
    config.serviceVersion ??
    process.env.APP_VERSION ??
    process.env.npm_package_version ??
    '0.0.0';
  const environment =
    config.environment ?? process.env.NODE_ENV ?? 'development';
  const endpoint = (
    config.endpoint ??
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ??
    'http://localhost:4318'
  ).replace(/\/$/, '');
  const sampleRate =
    config.tracesSampleRate ??
    numberFromEnv('OTEL_TRACES_SAMPLE_RATE', environment === 'production' ? 0.1 : 1);

  const configuration: Partial<NodeSDKConfiguration> = {
    serviceName,
    resource: resourceFromAttributes({
      'service.version': serviceVersion,
      'deployment.environment.name': environment,
    }),
    sampler: new ParentBasedSampler({
      root: new TraceIdRatioBasedSampler(sampleRate),
    }),
    instrumentations: getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
    }),
    metricReaders: config.metrics === true ? undefined : [],
  };

  if (config.logs !== false) {
    const processors: LogRecordProcessor[] = [];
    const stdout =
      config.stdout ??
      (environment !== 'production' ||
        process.env.OTEL_LOGS_STDOUT === 'true');

    if (stdout) {
      processors.push(
        new SimpleLogRecordProcessor({
          exporter: new JsonLogExporter(config.stdoutWriter),
        }),
      );
    }

    if (config.otlp !== false) {
      processors.push(
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter({
            url: signalUrl(endpoint, '/v1/logs'),
          }),
        }),
      );
    }

    configuration.logRecordProcessors = processors;
  }

  if (config.traces === false) {
    configuration.spanProcessors = [];
  } else {
    configuration.traceExporter = new OTLPTraceExporter({
      url: signalUrl(endpoint, '/v1/traces'),
    });
  }

  sdk = new NodeSDK(configuration);
  sdk.start();

  return sdk;
}

export async function stopTelemetry(): Promise<void> {
  const current = sdk;
  sdk = undefined;

  if (!current) {
    return;
  }

  const provider = logs.getLoggerProvider() as unknown as {
    forceFlush?: () => Promise<void>;
  };
  await provider.forceFlush?.().catch(() => undefined);
  await current.shutdown();
}

function signalUrl(endpoint: string, path: string): string {
  return endpoint.endsWith(path) ? endpoint : `${endpoint}${path}`;
}

function numberFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);

  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1
    ? parsed
    : fallback;
}
