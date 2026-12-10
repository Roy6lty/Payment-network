# 03 — Identity signing-key lookup endpoint

**What to build:** identity-service serves public-key metadata by `clientId` and `keyId`, so the gateway can verify real signatures end-to-end without a stubbed resolver. The response includes the algorithm, public key, status, and validity window; unknown keys return `404`.

**Blocked by:** None — can start immediately.

**Status:** resolved

- [x] A known client/key returns algorithm, public key, status, and validity window.
- [x] An unknown client/key returns `404`.
- [x] The gateway verifies a real signed request using this endpoint, with no test stub.
- [x] The response is cacheable (`ETag`/`Cache-Control`) and covered by tests.

**Resolution:** Added an env-seeded `SigningKeyStore` with strict record/key
validation and `GET /signing-keys/:clientId/:keyId` with `ETag`, `Cache-Control`,
and conditional `304` responses. The sandbox e2e now starts the real identity
service and serves the generated test key, so the gateway resolves keys over
HTTP with no resolver stub.
