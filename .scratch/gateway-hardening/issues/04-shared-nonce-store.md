# 04 — Shared nonce store (Redis) with safe dev fallback

**What to build:** Nonce replay protection works across multiple gateway replicas. Production uses a shared store with an atomic consume; development falls back to the in-memory store with a warning. Production refuses to start without the shared store so replicas cannot silently diverge.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] Two gateway instances reject a replayed nonce.
- [x] Consuming a nonce is atomic.
- [x] Development can explicitly select in-memory with a visible warning.
- [x] Production without the shared store refuses to start.
- [x] Tests cover replay across instances and both configuration modes.

**Resolution:** Added `RedisNonceStore` using `SET key 1 NX PX ttl` (no explicit
delete; Redis expires entries) plus a `createNonceStore` factory. `NONCE_STORE`
is required with no default: `memory` for local single-instance work, `redis`
with `REDIS_URL` for shared replay protection. Production refuses memory or a
missing Redis connection. Redis runs with AOF and `noeviction`; nonce-store
errors fail closed with `503`.
