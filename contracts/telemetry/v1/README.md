# Telemetry contract v1

This directory is the language-neutral contract for application telemetry. It is
consumed by every service, regardless of language.

The wire format is **OTLP** (OpenTelemetry Protocol). This contract defines the
custom parts that OTel does not:

- the `event_name` registry,
- the attribute names this project adds,
- the rules for IDs, timestamps, severity, and redaction.

## Signals

| Signal | Transport | Backend |
| --- | --- | --- |
| Traces | OTLP → OTel Collector | Observe / Tempo |
| Logs | OTLP → OTel Collector | Observe / Loki |
| Metrics | OTLP → OTel Collector | Observe / Prometheus |

Applications export to the Collector only. They never talk to a backend
directly and never write logs to Postgres.

## Required resource attributes

Set these through the OTel SDK (environment or resource):

- `service.name` — from `OTEL_SERVICE_NAME`
- `service.version` — from `APP_VERSION`
- `deployment.environment.name` — from `NODE_ENV` / deployment env

## Required log fields

OTel supplies most of these. The SDK wrapper must ensure:

- `timestamp` — RFC3339 UTC with `Z`
- `severity_text` — `TRACE|DEBUG|INFO|WARN|ERROR|FATAL`
- `severity_number` — OTel numbers `1|5|9|13|17|21`
- `body` — short human-readable summary
- `event_name` — one of the names in [events.md](events.md)
- `trace_id` / `span_id` — from the active OTel span, lowercase hex
- `request_id` / `correlation_id` — from request context or OTel baggage
- `schema_version` — `1.0.0`

Domain IDs (`participant_id`, `key_id`, `payment_id`, `attempt_id`) are
attributes, not required fields.

## Conventions

- Money is an integer in minor units. Never a float.
- IDs are strings. Never JSON numbers.
- Enums are strings, never ordinals.
- Attribute keys are snake_case for project attributes and OTel semantic
  convention names (dotted) where one exists, e.g. `http.request.method`.
- `trace_id` is 32 lowercase hex chars, `span_id` is 16.
- Additive changes only in v1. A breaking change means `v2` and a new
  `schema_version`.

## Never log

`x-signature`, `x-nonce`, `authorization`, cookies, raw request/response bodies,
OTP codes, passwords, tokens, private keys, API keys, and card data. The SDK
redacts these before emission; the Collector redacts again as a safety net.

## Adding a new language

1. Add the OTel SDK for that language and export OTLP to the same Collector.
2. Implement a thin wrapper that: sets resource attributes, reads the active
   span context, copies `request_id`/`correlation_id` from baggage or headers,
   applies redaction, and emits the events in [events.md](events.md).
3. Add a conformance test that emits the fixtures in `fixtures/` and validates
   the resulting records against `log-record.schema.json`.
4. Do not invent new attribute names. Add them here first.
