# 08 — Fast key revocation propagation

**What to build:** Revoked signing keys stop verifying within a defined SLA instead of waiting out the full cache lifetime, via a shorter configurable TTL and/or an invalidation path. Subsequent requests signed with the revoked key are rejected.

**Blocked by:** 03 — Identity signing-key lookup endpoint.

**Status:** resolved

- [x] Revocation takes effect within the defined SLA, or immediately on invalidation.
- [x] Requests signed with a revoked key return `401` after revocation.
- [x] The cache TTL is configurable and defaults to the chosen SLA.
- [x] Tests cover revocation and cache refresh.

**Resolution:** Defined the revocation SLA as the positive signing-key cache TTL.
`SIGNING_KEY_CACHE_TTL_MS` now defaults to `30000` (30 seconds), down from
`60000`, so a key marked `REVOKED` in identity-service stops verifying within
at most 30 seconds on every gateway replica. The value remains configurable for
environments that need a tighter window. The existing signature guard already
returns `401` for a `REVOKED` key; the fix is making the gateway refetch that
status quickly enough. Added resolver tests that cache an `ACTIVE` key, advance
fake time past the default and configured TTL, switch the identity response to
`REVOKED`, and assert the next resolve refetches and returns the revoked status.
The guard test already covers `REVOKED -> 401`.

Near-immediate invalidation via Redis pub/sub is deferred. Pub/sub is
fire-and-forget, so it would still need the TTL as a safety net, and
identity-service currently has no revocation API or event source. A
participant-facing key lifecycle API (create/list/rotate/revoke) and an
invalidation path should be separate tickets.

## Comments

- Follow-up on `feature/signing-key-invalidation`: implemented best-effort Redis
  pub/sub invalidation. Identity-service publishes a versioned
  `signing-key.revoked` event on the fixed `identity.signing-key.revoked`
  channel through `REDIS_URL`; api-gateway subscribes, deletes the matching
  cache entry, and clears the whole key cache on every subscription connect or
  reconnect. The internal `POST /signing-keys/{clientId}/{keyId}/revoke`
  endpoint is guarded by `IDENTITY_ADMIN_TOKEN` and remains in-memory. The 30s
  TTL is still the correctness fallback when an event is missed. The event
  contract lives at `contracts/identity/v1/signing-key-events.md`.
