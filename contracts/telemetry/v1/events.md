# Event registry v1

Every log record must use one of these `event_name` values. Add new events here
before emitting them. Keep attributes stable; dashboards and alerts depend on
them.

## HTTP

| Event | Level | Required attributes |
| --- | --- | --- |
| `http.request.completed` | info | `http.request.method`, `url.path`, `http.response.status_code`, `http.response.duration_ms`, `outcome` |
| `http.request.rejected` | warn | same as above |
| `http.request.failed` | error | same as above |
| `http.request.error` | warn/error | `http.request.method`, `url.path`, `http.response.status_code`, `error.kind`, `error.message` |
| `http.request.slow` | warn | `http.request.method`, `url.path`, `http.response.duration_ms` |

## Security

| Event | Level | Required attributes |
| --- | --- | --- |
| `security.signature.rejected` | warn | `error.kind`, `reason` |
| `security.nonce.replayed` | warn | `participant_id` (when known) |
| `security.signing_key.revoked_use` | warn | `participant_id`, `key_id` |
| `rate_limit.exceeded` | warn | `rate_limit.policy`, `http.response.status_code` |

## Downstream and infrastructure

| Event | Level | Required attributes |
| --- | --- | --- |
| `downstream.request.failed` | error | `downstream.service`, `error.kind` |
| `circuit.opened` | warn | `downstream.service`, `circuit.open_ms` |
| `circuit.half_open` | info | `downstream.service` |
| `circuit.closed` | info | `downstream.service` |
| `redis.error` | error | `error.kind` |
| `store.fallback` | warn | `store.name`, `store.mode` |

## Lifecycle

| Event | Level | Required attributes |
| --- | --- | --- |
| `app.started` | info | `service.name` |
| `app.stopped` | info | `service.name` |

## Application

| Event | Level | Required attributes |
| --- | --- | --- |
| `application.log` | trace/info/warn | none; body is a short diagnostic message |
| `application.error` | error | `error.type`, `error.message`; `error.stack` when available |

`application.log` is the fallback for framework and diagnostic messages that are
not domain events. Prefer a specific event above whenever one exists.

## Business

Payment/audit events are **not** application logs. They are written to the
append-only audit store transactionally. Do not emit them here.
