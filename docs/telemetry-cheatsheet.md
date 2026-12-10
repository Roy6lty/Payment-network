# Telemetry cheat sheet

Practical guide for working with `@app/telemetry`. You should not need to touch
the OTel SDK directly for normal application work.

## The three concepts

1. **Provider** — owns tracing and logging.
2. **Processor** — queues records. Batch in production, simple locally.
3. **Exporter** — sends records to stdout or the Collector.

Everything else is wiring. The wiring lives in `libs/telemetry/src/bootstrap.ts`.

## Normal application code

Use Nest's logger for ordinary messages. It is globally overridden, so it emits
through `TelemetryLogger` automatically:

```ts
import { Logger } from '@nestjs/common';

const logger = new Logger(PaymentIntentService.name);

logger.log('Payment intent created');
logger.warn('Bank adapter slow');
logger.error(new Error('Bank adapter failed'));
```

Use `emitEvent` for structured domain events:

```ts
import { getTelemetryLogger, setPaymentId } from '@app/telemetry';

setPaymentId(paymentId);

getTelemetryLogger().emitEvent(
  'http.request.completed',
  {
    'http.request.method': 'POST',
    'url.path': '/v1/payment-intents',
    'http.response.status_code': 201,
    'http.response.duration_ms': 42.5,
    outcome: 'success',
  },
  'info',
);
```

`emitEvent(event, attributes, level)` levels: `trace`, `debug`, `info`, `warn`,
`error`, `fatal`. Allowed event names are in
[`contracts/telemetry/v1/events.md`](../../contracts/telemetry/v1/events.md).
Plain logs use `application.log`; errors use `application.error`.

## Context helpers

These enrich every subsequent log in the request:

```ts
import {
  getRequestContext,
  setAttemptId,
  setParticipant,
  setPaymentId,
} from '@app/telemetry';
```

- `setParticipant({ clientId, keyId })` — usually called by the auth guard.
- `setPaymentId(paymentId)` — call after resolving the payment.
- `setAttemptId(attemptId)` — call after creating or resolving an attempt.
- `getRequestContext()` — read `requestId`, `correlationId`, `traceId`, etc.

The request context uses `AsyncLocalStorage`, so it follows the request through
services, filters, and interceptors.

## IDs and correlation

- `x-request-id` and `x-correlation-id` are accepted if UUID v4; otherwise
  generated.
- Both are returned on the response.
- Both are propagated to downstream services through W3C baggage.
- `traceparent` is propagated automatically by OTel HTTP instrumentation.
- Do not manually create trace IDs.

## Local development

Run the service normally:

```bash
NONCE_STORE=memory RATE_LIMIT_STORE=memory npm run start:api-gateway
```

Outside production, every log is written to stdout as one JSON object per line.
That is enough for local debugging; the Collector is optional.

To exercise the full OTLP pipeline:

```bash
docker compose up otel-collector
```

Then inspect the Collector logs. In production stdout is off and logs go only to
the Collector.

## Environment variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Collector HTTP endpoint | `http://localhost:4318` |
| `OTEL_TRACES_SAMPLE_RATE` | Root trace sample rate | `1` local, `0.1` production |
| `LOG_LEVEL` | Minimum app log level | `info` |
| `LOG_SAMPLE_RATE` | Successful request log sampling | `1` local, `0.1` production |
| `OTEL_LOGS_STDOUT` | Keep JSON stdout logs in production | unset |
| `OTEL_SDK_DISABLED` | Disable telemetry entirely | unset |
| `OTEL_DIAG_LEVEL` | Print OTel SDK diagnostics | unset |

Errors and warnings are always logged. Sampling only applies to successful HTTP
request logs.

## Production pipeline

```text
app log
  -> TelemetryLogger
  -> BatchLogRecordProcessor
  -> OTLPLogExporter
  -> Collector /v1/logs
  -> Observe / Loki
```

Traces follow the same shape through the trace exporter. The Collector owns
backend credentials, retries, and secondary redaction.

## Never log

Never log `x-signature`, `x-nonce`, `authorization`, cookies, raw request or
response bodies, OTPs, passwords, tokens, private keys, API keys, or card data.
The SDK redacts these, and the Collector redacts again, but do not put them in
logs in the first place.

## Testing telemetry

Always import `logs` from `@opentelemetry/api`, not `@opentelemetry/api-logs`.
Importing from `api-logs` creates a second global registry and records silently
disappear.

```ts
import { logs } from '@opentelemetry/api';
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from '@opentelemetry/sdk-logs';
import { resetTelemetryLogger } from '@app/telemetry';

const exporter = new InMemoryLogRecordExporter();
const provider = new LoggerProvider({
  processors: [new SimpleLogRecordProcessor({ exporter })],
});

logs.setGlobalLoggerProvider(provider);
resetTelemetryLogger();

// ... exercise code that logs ...

await provider.shutdown();
logs.disable();
```

If you start the real SDK, use `stopTelemetry()` or
`logs.getLoggerProvider().forceFlush()` before asserting.

## Troubleshooting

**No logs at all**
- SDK not started, or `OTEL_SDK_DISABLED=true`.
- `LOG_LEVEL` too high.
- In production, stdout is off by design; check the Collector.

**No `trace_id`**
- No active span. Auto-instrumentation must load before Nest; keep
  `import './telemetry.js'` first in `main.ts`.
- The request may be sampled out.

**Logs missing on shutdown**
- Use `stopTelemetry()`, which force-flushes before shutdown.

**Duplicate logs locally**
- Expected: one copy from stdout, one visible in the Collector debug exporter.

**Cross-service trace missing**
- Check that both services start telemetry before Nest and use the same
  Collector endpoint.
- Check `traceparent` and `baggage` headers on the downstream request.

## File map

- `context.ts` — request context and baggage.
- `logger.ts` — Nest logger adapter and event normalization.
- `middleware.ts` — request IDs, headers, completion logs.
- `exception.interceptor.ts` — `http.request.error`.
- `bootstrap.ts` — SDK, processors, exporters, sampling.
- `json-log.exporter.ts` — local JSON stdout and contract mapping.
- `redact.ts` — secret removal and truncation.
- `sampling.ts` — successful request log sampling.

## Contract and schema version

The logical log contract is in `contracts/telemetry/v1`. Every record carries
`schema_version: "1.0.0"`. Additive changes stay in `v1`; breaking changes get
a `v2` directory and a new schema version.
