# 01 — Propagate the authenticated participant downstream

**What to build:** After signature verification, the gateway forwards the verified participant identity (`clientId` and `keyId`) to downstream services and strips any participant identity the caller supplied. Payment-service can then use the caller identity to authorize the action against the payment.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] A signed request reaches payment-service carrying the verified `clientId` and `keyId`.
- [x] Participant headers supplied by the caller are stripped or overwritten before forwarding.
- [x] Unsigned or invalid requests never reach downstream services.
- [x] Automated tests cover both the forwarded identity and a spoofing attempt.
