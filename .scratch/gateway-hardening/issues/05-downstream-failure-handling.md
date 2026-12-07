# 05 — Downstream failure handling (timeouts, circuit breaker, 503/504)

**What to build:** When payment-service is slow or unavailable, the gateway fails fast instead of hanging: `504` on timeout, `503` with `Retry-After` while the circuit is open, and automatic recovery once the service is healthy. `POST` requests are never automatically retried; clients retry with the same idempotency key.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] A downstream timeout returns `504` with `Retry-After`.
- [x] An open circuit returns `503` with `Retry-After`.
- [x] The circuit recovers automatically when the downstream is healthy.
- [x] `POST` requests are not retried automatically.
- [x] Tests simulate down, slow, and recovered downstream states.

**Resolution:** Added a per-process `CircuitBreakerRegistry` keyed by downstream
service, a `PAYMENT_SERVICE_TIMEOUT_MS` fetch deadline, and a global filter that
sets `Retry-After`. The signature guard checks the circuit before consuming the
nonce, so an open circuit returns `503` without burning the nonce. Downstream
`5xx`/timeouts open the circuit after `CIRCUIT_FAILURE_THRESHOLD` consecutive
failures; a half-open probe with jitter and exponential backoff closes it on
success. `4xx` responses do not trip the breaker, and `POST` requests are never
retried automatically.
