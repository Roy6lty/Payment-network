# 07 — Correlated structured logging and tracing

**What to build:** A single request is traceable across the gateway and payment-service using request, correlation, trace, and participant identifiers. Logs are structured JSON, and signatures, raw bodies, and secrets are never logged.

**Blocked by:** 01 — Propagate the authenticated participant downstream.

**Status:** resolved

- [x] Logs are structured and include request, correlation, trace, and participant identifiers.
- [x] Trace context is propagated to payment-service.
- [x] Signatures, raw request bodies, and secrets are not logged.
- [x] Tests or inspection confirm correlation across services.

**Resolution:** Added an OTel-based telemetry library in `libs/telemetry`.
`NodeSDK` starts before Nest modules load, registers HTTP auto-instrumentation,
and exports OTLP traces and logs to the shared Collector. The `TelemetryLogger`
implements `LoggerService`, maps Nest logs to OTel log records, and enriches
them with request/correlation/trace/span IDs plus participant, payment, and
attempt IDs. `TelemetryMiddleware` accepts or generates UUID request and
correlation IDs, puts them in OTel baggage, and logs
`http.request.completed|rejected|failed`; `TelemetryExceptionInterceptor` logs
`http.request.error`. A JSON stdout exporter keeps local logs readable while
production uses OTLP only.

A language-neutral contract lives in `contracts/telemetry/v1` with the event
registry, log-record schema, and fixtures. Redaction strips signatures, nonces,
authorization, cookies, raw bodies, OTPs, and tokens before emission; the
Collector redacts again. A full smoke run across identity-service,
payment-service, and api-gateway produced one trace ID
(`4e52b17a4ef9e930b5bde9593f06b530`) and one request/correlation ID on both
services, with the payment ID attached downstream. Unit tests cover logger
mapping, redaction, sampling, middleware, and stdout/contract mapping; lint and
both service builds pass.
