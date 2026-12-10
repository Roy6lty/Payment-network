# Payment Network

A NestJS payment network. Businesses create payment intents, the network routes
them to a bank, the customer authorizes the payment, and the network records the
result. Each service is independently runnable, communicates over HTTP, and owns
its own state - no service reads another service's database.

> **Status:** a functional prototype. State is in memory and several services
> are still health-only. See
> [docs/completion-roadmap.md](docs/completion-roadmap.md) for the gap analysis.

## Architecture

```text
Business (merchant)
   |
   | signed HTTPS request
   v
api-gateway :3001 ---- GET /signing-keys/:clientId/:keyId ----> identity-service :3002
   |
   | x-participant-id / x-participant-key-id
   v
payment-service :3003
   |
   v
bank-integration-service :3004
   |
   v
sandbox-bank :3005  (customer authorization page)
   |
   | authorization callback
   v
bank-integration-service :3004 -> payment-service :3003
```

| Service | Port | Responsibility |
| --- | --- | --- |
| `api-gateway` | 3001 | Public API. Verifies Ed25519 request signatures, rejects replays, forwards the authenticated participant. |
| `identity-service` | 3002 | Participant and signing-key registry. Serves public-key metadata by `clientId` and `keyId`. |
| `payment-service` | 3003 | Payment intent lifecycle, idempotency, authorization sessions, bank result mapping. |
| `bank-integration-service` | 3004 | Routes by `bankCategory`, adapts bank responses, receives authorization callbacks. |
| `sandbox-bank` | 3005 | In-memory sandbox bank and the customer authorization page. |
| `notification-service` | 3006 | Signed business webhooks. Health only today. |
| `reconciliation-service` | 3007 | Resolution of `UNKNOWN` payments. Health only today. |
| `audit-service` | 3008 | Audit trail. Health only today. |

All payment state currently lives in `Map` objects inside each process. A restart
loses it. PostgreSQL, queues, and outbox workers are planned, not present.

## Trust boundary

Every `api-gateway` route except `GET /health` requires a request signature.
Keys are **asymmetric** (Ed25519): the business signs with a private key it
never shares; the network stores only the matching public key.

Required headers:

| Header | Meaning |
| --- | --- |
| `x-client-id` | Registered participant identifier. |
| `x-key-id` | Identifier of the participant's signing key. |
| `x-timestamp` | ISO-8601 send time. Rejected outside the allowed clock skew. |
| `x-nonce` | Unique per request, max 128 characters. Replays are rejected. |
| `x-signature` | Ed25519 signature, base64url encoded. |

The signed canonical string is:

```text
{METHOD}\n{originalUrl}\n{TIMESTAMP}\n{NONCE}\n{SHA256_HEX(rawBody)}
```

The gateway resolves the public key from the identity service, verifies the
signature, then consumes the nonce. On success it forwards the verified identity
to `payment-service` as `x-participant-id` and `x-participant-key-id`; inbound
values for those headers are never forwarded. Internal services trust those
headers, so they must not be publicly reachable.

Full details, including signing from Node and the identity contract, are in
[services/README.md](services/README.md#request-signing).

## Payment flow (sandbox)

1. Create an intent through the gateway with `bankCategory: "SANDBOX"`.
2. Create an authorization session for it; the response includes an
   `authorizationUrl`.
3. Open that URL (`/authorize/{sessionId}` on `sandbox-bank`) and approve or
   decline. With `SANDBOX_REQUIRE_OTP=true`, the customer also enters a one-time
   code printed to the sandbox bank's console.
4. The sandbox bank posts the authorization reference to the network callback.
   `payment-service` stores it against the intent.
5. Confirm the intent with the reference the bank delivered. `payment-service`
   maps the bank result to `APPROVED`, `DECLINED`, or `UNKNOWN`.

Confirm rejects an authorization reference that does not match the one the bank
delivered.

## Prerequisites

- Node.js 20 or newer.
- npm.

## Install

```bash
npm install
```

## Run the services

Each service is a separate Nest application. Start them in dependency order:

```bash
# 1. Identity service (must hold the public keys the gateway will verify)
IDENTITY_SIGNING_KEYS='[{"clientId":"biz_demo","keyId":"key_demo","algorithm":"Ed25519","publicKey":"<base64 SPKI DER>","status":"ACTIVE"}]' \
  npm run start:identity-service

# 2. Sandbox bank
NETWORK_CALLBACK_URL=http://localhost:3004/authorization-callbacks \
  npm run start:sandbox-bank

# 3. Bank integration
SANDBOX_BANK_URL=http://localhost:3005 \
  npm run start:bank-integration-service

# 4. Payment service
BANK_INTEGRATION_SERVICE_URL=http://localhost:3004 \
  npm run start:payment-service

# 5. API gateway (single local instance)
PAYMENT_SERVICE_URL=http://localhost:3003 \
  IDENTITY_SERVICE_URL=http://localhost:3002 \
  NONCE_STORE=memory \
  npm run start:api-gateway
```

`notification-service`, `reconciliation-service`, and `audit-service` can be
started with their `npm run start:<service>` scripts; they currently expose only
`GET /health`.

> The gateway fails closed: if `identity-service` is unavailable or the key is
> unknown, signed requests return `503` or `401`. The e2e suite runs the real
> identity service and seeds it with a generated public key.

`NONCE_STORE` is required; there is no implicit default. Use `memory` only for a
single local gateway. For Redis, start the container and point the gateway at it:

```bash
docker compose up -d redis

PAYMENT_SERVICE_URL=http://localhost:3003 \
  IDENTITY_SERVICE_URL=http://localhost:3002 \
  NONCE_STORE=redis \
  REDIS_URL=redis://localhost:6379 \
  npm run start:api-gateway
```

The compose Redis uses `appendonly yes`, `appendfsync always`, a persistent
volume, and `maxmemory-policy noeviction`. If Redis is full, writes fail and the
gateway returns `503` instead of evicting nonces.

If `payment-service` is slow or unavailable, the gateway fails fast instead of
hanging. A downstream timeout returns `504`; an open circuit returns `503`; both
include `Retry-After`. Downstream `5xx` responses count toward opening the
circuit, while `4xx` responses do not. `POST` requests are never retried
automatically - retry with the same idempotency key, a fresh timestamp, and a
new nonce/signature.

After the signature verifies, the gateway applies a token-bucket rate limit per
verified `clientId`. Every protected route consumes a global bucket plus a
route-specific bucket; both are checked and consumed atomically, so exhausting a
route does not block other routes, while exhausting the global bucket blocks
everything. Exceeding either returns `429` with `Retry-After`,
`RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset`. Failed signature
attempts use a separate, tighter bucket keyed by the request IP. Counters live
in Redis for multiple gateway replicas, with a Lua script making the multi-bucket
check atomic.

## Build

```bash
npm run build:services      # build every service
npm run build:api-gateway   # build one service
```

## Test

```bash
npm test          # unit tests
npm run test:e2e  # end-to-end sandbox flow
npm run test:cov  # coverage
npm run lint      # oxlint, type-aware
```

The e2e suite boots the gateway, payment service, bank integration service, and
sandbox bank in-process, then drives an approved, a declined, and a
bank-callback payment end to end.

## API

Gateway routes:

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | `200` service status |
| `POST` | `/v1/payment-intents` | Signed | `201` payment intent |
| `POST` | `/v1/payment-intents/:paymentId/confirm` | Signed | `200` updated intent |
| `POST` | `/v1/payment-intents/:paymentId/authorization-session` | Signed | `201` authorization session |

Internal `payment-service` routes omit the `/v1` prefix and are not meant to be
exposed publicly.

## Configuration

| Variable | Service | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | all | per service | Listen port. |
| `PAYMENT_SERVICE_URL` | api-gateway | `http://localhost:3003` | Downstream payment service. |
| `PAYMENT_SERVICE_TIMEOUT_MS` | api-gateway | `2000` | Downstream payment-service timeout; a timeout returns `504`. |
| `CIRCUIT_FAILURE_THRESHOLD` | api-gateway | `5` | Consecutive downstream failures before the circuit opens. |
| `CIRCUIT_OPEN_MS` | api-gateway | `10000` | Initial circuit-open cooldown. |
| `CIRCUIT_OPEN_MAX_MS` | api-gateway | `60000` | Maximum circuit-open cooldown after repeated probe failures. |
| `CIRCUIT_JITTER_RATIO` | api-gateway | `0.2` | Jitter fraction added to the next probe time. |
| `IDENTITY_SERVICE_URL` | api-gateway | `http://localhost:3002` | Signing-key lookup. |
| `IDENTITY_SIGNING_KEYS` | identity-service | none | JSON array of public-key records read at startup. |
| `IDENTITY_ADMIN_TOKEN` | identity-service | none | Enables the internal signing-key revoke endpoint. |
| `IDENTITY_SERVICE_TIMEOUT_MS` | api-gateway | `2000` | Key lookup timeout. |
| `SIGNING_KEY_CACHE_TTL_MS` | api-gateway | `30000` | Positive key cache lifetime and revocation SLA. |
| `SIGNING_KEY_NEGATIVE_CACHE_TTL_MS` | api-gateway | `2000` | Unknown-key cache lifetime. |
| `SIGNING_KEY_CACHE_MAX_ENTRIES` | api-gateway | `10000` | Key cache size bound. |
| `SIGNATURE_MAX_SKEW_MS` | api-gateway | `300000` | Allowed clock skew. |
| `NONCE_STORE` | api-gateway | none (required) | `memory` for local single-instance, `redis` for shared. |
| `REDIS_URL` | api-gateway, identity-service | none | Required when `NONCE_STORE=redis` or `RATE_LIMIT_STORE=redis`; also used for revocation pub/sub. |
| `RATE_LIMIT_STORE` | api-gateway | falls back to `NONCE_STORE` | `memory` for local single-instance, `redis` for shared counters. |
| `RATE_LIMIT_WINDOW_MS` | api-gateway | `60000` | Default token-bucket refill window. |
| `RATE_LIMIT_GLOBAL_LIMIT` | api-gateway | `600` | Per-client limit across all protected routes. |
| `RATE_LIMIT_CREATE_LIMIT` | api-gateway | `120` | Per-client create-intent limit. |
| `RATE_LIMIT_CONFIRM_LIMIT` | api-gateway | `300` | Per-client confirm limit. |
| `RATE_LIMIT_AUTHORIZATION_LIMIT` | api-gateway | `120` | Per-client authorization-session limit. |
| `RATE_LIMIT_FAILED_SIGNATURE_LIMIT` | api-gateway | `20` | Per-IP failed-signature attempt limit. |
| `RATE_LIMIT_BURST_RATIO` | api-gateway | `1` | Token-bucket capacity as a fraction of the window limit. |
| `REQUEST_BODY_LIMIT` | api-gateway | `16kb` | Maximum JSON request body size. |
| `MAX_MERCHANT_ORDER_ID_LENGTH` | api-gateway | `64` | Maximum merchant order ID length. |
| `MAX_IDEMPOTENCY_KEY_LENGTH` | api-gateway | `128` | Maximum idempotency key length. |
| `MAX_AUTHORIZATION_REFERENCE_LENGTH` | api-gateway | `256` | Maximum authorization reference length. |
| `MAX_BANK_CATEGORY_LENGTH` | api-gateway | `64` | Maximum bank category length. |
| `BANK_INTEGRATION_SERVICE_URL` | payment-service | `http://localhost:3004` | Bank integration service. |
| `SANDBOX_BANK_URL` | bank-integration-service | `http://localhost:3005` | Sandbox bank. |
| `BANK_ADAPTER_TIMEOUT_MS` | bank-integration-service | `2000` | Bank adapter timeout. |
| `PUBLIC_URL` | sandbox-bank | `http://localhost:3005` | Base URL for authorization links. |
| `NETWORK_CALLBACK_URL` | sandbox-bank | none | Where the bank posts authorization results. |
| `NETWORK_CALLBACK_TIMEOUT_MS` | sandbox-bank | `2000` | Callback timeout. |
| `SANDBOX_REQUIRE_OTP` | sandbox-bank | unset | Require an OTP on the authorization page. |
| `SANDBOX_OTP` | sandbox-bank | random | Fixed OTP for deterministic tests. |
| `SANDBOX_OTP_TTL_MS` | sandbox-bank | `300000` | OTP lifetime. |
| `SANDBOX_OTP_MAX_ATTEMPTS` | sandbox-bank | `3` | Wrong guesses before lockout. |

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) - Gitflow workflow, commit style, pull requests, releases, and issue tracking.
- [CODING_STANDARDS.md](CODING_STANDARDS.md) - language, naming, module, security, testing, and documentation rules.
- [services/README.md](services/README.md) - service contracts, signing details, sandbox flow.
- [contracts/identity/v1/signing-key-events.md](contracts/identity/v1/signing-key-events.md) - signing-key revocation event contract.
- [docs/telemetry-cheatsheet.md](docs/telemetry-cheatsheet.md) - practical telemetry usage and troubleshooting.
- [docs/completion-roadmap.md](docs/completion-roadmap.md) - gap analysis and build order.
- [docs/microservices-architecture-plan.md](docs/microservices-architecture-plan.md) - target architecture.
- [docs/agents/](docs/agents/) - issue tracker, triage labels, and domain doc conventions.
- [AGENTS.md](AGENTS.md) - production telemetry (NestJS Observe) and agent workflows.

## Known limitations

- State is in memory; restarting a service loses its data.
- Identity keys are seeded from `IDENTITY_SIGNING_KEYS`; the only admin
  operation is an internal revoke endpoint, and there is no rotation workflow or
  database-backed registry yet.
- The in-memory nonce store is dev-only; set `NONCE_STORE=redis` for
  multiple gateway replicas.
- Circuit-breaker state is per gateway process, not shared across replicas.
- Rate-limit counters are shared only when `RATE_LIMIT_STORE=redis`. Failed
  signature attempts are keyed by request IP, so NAT or proxy configuration can
  group unrelated clients.
- Invalid request bodies still consume rate-limit tokens because the signature
  guard runs before body validation.
- No persistence, outbox, queues, retries, webhooks, reconciliation, or audit yet.
- Only the sandbox bank is implemented; there is no real bank integration.
- The gateway does not yet validate request bodies or rate-limit callers.
