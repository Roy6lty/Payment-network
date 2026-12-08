import { logs } from '@opentelemetry/api';
import { startTelemetry, stopTelemetry } from './bootstrap.js';
import { getTelemetryLogger, resetTelemetryLogger } from './logger.js';

describe('startTelemetry', () => {
  afterEach(async () => {
    await stopTelemetry();
    logs.disable();
    resetTelemetryLogger();
    vi.restoreAllMocks();
  });

  it('writes JSON log records to stdout in development', async () => {
    const writes: string[] = [];

    startTelemetry({
      serviceName: 'test-service',
      environment: 'development',
      endpoint: 'http://127.0.0.1:9',
      traces: false,
      otlp: false,
      stdout: true,
      stdoutWriter: (line) => writes.push(line),
    });
    resetTelemetryLogger();

    getTelemetryLogger().log('hello from telemetry');
    await (
      logs.getLoggerProvider() as unknown as {
        forceFlush?: () => Promise<void>;
      }
    ).forceFlush?.();
    await stopTelemetry();

    const output = writes.join('');
    expect(output).toContain('"body":"hello from telemetry"');
    expect(output).toContain('"service_name":"test-service"');
    expect(output).toContain('"deployment_environment":"development"');
  });
});
