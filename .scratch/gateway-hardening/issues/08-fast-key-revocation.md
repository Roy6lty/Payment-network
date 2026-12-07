# 08 — Fast key revocation propagation

**What to build:** Revoked signing keys stop verifying within a defined SLA instead of waiting out the full cache lifetime, via a shorter configurable TTL and/or an invalidation path. Subsequent requests signed with the revoked key are rejected.

**Blocked by:** 03 — Identity signing-key lookup endpoint.

**Status:** ready-for-agent

- [ ] Revocation takes effect within the defined SLA, or immediately on invalidation.
- [ ] Requests signed with a revoked key return `401` after revocation.
- [ ] The cache TTL is configurable and defaults to the chosen SLA.
- [ ] Tests cover revocation and cache refresh.
