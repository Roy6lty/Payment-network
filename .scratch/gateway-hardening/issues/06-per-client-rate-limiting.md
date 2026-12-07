# 06 — Per-client rate limiting

**What to build:** The gateway applies configurable rate limits per verified client for create, confirm, and general traffic, plus tighter limits on failed signature attempts. Exceeding a limit returns `429` with `Retry-After` and rate-limit headers, and one noisy client cannot starve others.

**Blocked by:** 01 — Propagate the authenticated participant downstream.

**Status:** resolved

- [x] Limits apply per `clientId` across the protected routes.
- [x] Exceeding a limit returns `429` with `Retry-After` and rate-limit headers.
- [x] Other clients are unaffected by one client's traffic.
- [x] Limits are configurable and covered by tests.

**Resolution:** Added a Redis-backed token-bucket limiter with an atomic Lua
script. Each protected request consumes a global per-client bucket plus a
route-specific bucket in one all-or-nothing operation: exhausting a route only
blocks that route, while exhausting the global bucket blocks all routes for the
client. Failed signature attempts use a separate tighter bucket keyed by request
IP. Responses include `RateLimit-Limit`, `RateLimit-Remaining`, and
`RateLimit-Reset`; `429` adds `Retry-After`. Limits, windows, and burst capacity
are configurable per policy, and `RATE_LIMIT_STORE` falls back to `NONCE_STORE`
so Redis is shared across replicas. Tests cover route isolation, global
exhaustion, client isolation, nonce preservation, failed-signature limits, and
the Redis script call.
