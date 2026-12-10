# Services

Each directory under `services/` is an independently runnable NestJS
application. Services communicate through explicit HTTP/gRPC contracts and
versioned events. No service may access another service's database.

Current service applications:

- `api-gateway`
- `identity-service`
- `payment-service`
- `bank-integration-service`
- `sandbox-bank`
- `notification-service`
- `reconciliation-service`
- `audit-service`

## Sandbox payment flow

The bank integration service routes requests by the payment's `bankCategory`. The
`SANDBOX` category is registered by default and calls the in-memory bank exposed
by `sandbox-bank`.

Run the services in this order:

```bash
NETWORK_CALLBACK_URL=http://localhost:3004/authorization-callbacks npm run start:sandbox-bank
SANDBOX_BANK_URL=http://localhost:3005 PAYMENT_SERVICE_URL=http://localhost:3003 npm run start:bank-integration-service
BANK_INTEGRATION_SERVICE_URL=http://localhost:3004 npm run start:payment-service
PAYMENT_SERVICE_URL=http://localhost:3003 npm run start:api-gateway
```

Create a payment with `bankCategory: "SANDBOX"`, then create its authorization
session. The returned `authorizationUrl` points at the sandbox bank's customer
page (`/authorize/{sessionId}`), where the customer clicks Approve or Decline
before the payment is confirmed. The JSON `approve`/`decline` endpoints remain
available for automated tests.

The page is click-only by default. Set `SANDBOX_REQUIRE_OTP=true` to add an OTP
step. The sandbox bank generates a per-session code, stores only its hash, and
"delivers" it by printing it to its own console (simulating SMS). The customer
types it into the page.

OTP behaviour:

- `SANDBOX_OTP_TTL_MS` — code lifetime, default `300000` (5 minutes), capped by
  the session expiry.
- `SANDBOX_OTP_MAX_ATTEMPTS` — wrong guesses before the code locks, default `3`.
- `SANDBOX_OTP` — optional fixed code for deterministic tests; when unset a
  random 6-digit code is generated.
- Codes are one-time use. The page's **Resend code** button issues a fresh code.

The OTP is validated by the sandbox bank and never reaches the payment network. When the sandbox session moves to `AUTHORIZED` or
`DECLINED`, the sandbox bank posts the authorization reference to the network
callback (`POST /authorization-callbacks` on the bank integration service), which
forwards it to the payment service and stores it against the payment intent.
Confirm rejects an authorization reference that does not match the one the bank
delivered. The adapter maps the bank's raw response to the network response,
including `transactionId`, `bankReference`, and `declineCode`.

## Request signing

Every `api-gateway` route except `GET /health` requires an Ed25519 request
signature. The gateway only ever stores public keys; the business keeps its
private key.

Required headers:

| Header         | Meaning                                        |
| -------------- | ---------------------------------------------- |
| `x-client-id`  | Registered participant/client identifier.      |
| `x-key-id`     | Identifier of the participant's signing key.   |
| `x-timestamp`  | ISO-8601 request time; rejected when too old.  |
| `x-nonce`      | Unique value per request, max 128 characters.  |
| `x-signature`  | Ed25519 signature, base64url encoded.          |

The signed canonical string is:

```text
{METHOD}\n{originalUrl}\n{TIMESTAMP}\n{NONCE}\n{SHA256_HEX(rawBody)}
```

The body hash is over the exact raw request bytes, so sign the same bytes you
send. The gateway consumes the nonce only after the signature verifies, so an
invalid signature cannot burn a valid nonce.

Signing a request from Node:

```ts
import { createHash, sign } from 'node:crypto';

const timestamp = new Date().toISOString();
const nonce = crypto.randomUUID();
const body = JSON.stringify({ amount: 25000, currency: 'NGN' });
const bodyHash = createHash('sha256').update(body).digest('hex');
const canonical = ['POST', '/v1/payment-intents', timestamp, nonce, bodyHash].join('\n');
const signature = sign(null, Buffer.from(canonical), privateKey).toString('base64url');
```

The gateway resolves the public key from the identity service:

```text
GET {IDENTITY_SERVICE_URL}/signing-keys/{clientId}/{keyId}
```

The response is `{ clientId, keyId, algorithm: "Ed25519", publicKey, status,
validFrom?, validTo? }`, where `publicKey` is base64 SPKI DER and `status` is
`ACTIVE`, `RETIRING`, or `REVOKED`. A `404` is cached briefly as an unknown key;
other failures fail closed with `503`. Verified keys are cached for
`SIGNING_KEY_CACHE_TTL_MS` (default `30000`). This TTL is also the revocation
SLA: after identity marks a key `REVOKED`, the gateway rejects new requests
signed with it within at most this window.

When `REDIS_URL` is configured, identity-service publishes a revocation event
and the gateway subscribes and deletes the matching cache entry immediately.
Redis pub/sub is best effort, so the TTL remains the correctness guarantee. The
gateway clears its entire signing-key cache whenever its Redis subscription
connects or reconnects, and ignores malformed or unknown-version events. See
[`contracts/identity/v1/signing-key-events.md`](../contracts/identity/v1/signing-key-events.md).

Gateway environment variables:

- `IDENTITY_SERVICE_URL` — identity service base URL, default `http://localhost:3002`.
- `IDENTITY_SERVICE_TIMEOUT_MS` — key lookup timeout, default `2000`.
- `SIGNING_KEY_CACHE_TTL_MS` — positive cache lifetime and revocation SLA, default `30000`.
- `SIGNING_KEY_NEGATIVE_CACHE_TTL_MS` — unknown-key cache lifetime, default `2000`.
- `SIGNING_KEY_CACHE_MAX_ENTRIES` — cache size bound, default `10000`.
- `SIGNATURE_MAX_SKEW_MS` — allowed clock skew, default `300000`.
- `REQUEST_BODY_LIMIT` — maximum JSON body size, default `16kb`.
- `MAX_MERCHANT_ORDER_ID_LENGTH` — merchant order ID limit, default `64`.
- `MAX_IDEMPOTENCY_KEY_LENGTH` — idempotency key limit, default `128`.
- `MAX_AUTHORIZATION_REFERENCE_LENGTH` — authorization reference limit, default `256`.
- `MAX_BANK_CATEGORY_LENGTH` — bank category limit, default `64`.
- `PAYMENT_SERVICE_TIMEOUT_MS` — downstream payment-service timeout, default `2000`.
- `CIRCUIT_FAILURE_THRESHOLD` — consecutive failures before the circuit opens, default `5`.
- `CIRCUIT_OPEN_MS` — initial circuit-open cooldown, default `10000`.
- `CIRCUIT_OPEN_MAX_MS` — maximum cooldown after repeated probe failures, default `60000`.
- `CIRCUIT_JITTER_RATIO` — jitter fraction on the next probe time, default `0.2`.
- `RATE_LIMIT_STORE` — `memory` or `redis`; falls back to `NONCE_STORE`.
- `RATE_LIMIT_WINDOW_MS` — default token-bucket window, default `60000`.
- `RATE_LIMIT_GLOBAL_LIMIT` — per-client limit across all protected routes, default `600`.
- `RATE_LIMIT_CREATE_LIMIT` — create-intent limit, default `120`.
- `RATE_LIMIT_CONFIRM_LIMIT` — confirm limit, default `300`.
- `RATE_LIMIT_AUTHORIZATION_LIMIT` — authorization-session limit, default `120`.
- `RATE_LIMIT_FAILED_SIGNATURE_LIMIT` — failed-signature limit per IP, default `20`.
- `RATE_LIMIT_BURST_RATIO` — token-bucket capacity relative to the window limit, default `1`.
- Each policy also accepts a window override: `RATE_LIMIT_GLOBAL_WINDOW_MS`,
  `RATE_LIMIT_CREATE_WINDOW_MS`, `RATE_LIMIT_CONFIRM_WINDOW_MS`,
  `RATE_LIMIT_AUTHORIZATION_WINDOW_MS`, and
  `RATE_LIMIT_FAILED_SIGNATURE_WINDOW_MS`.

After a request verifies, the gateway forwards the participant to downstream
services as `x-participant-id` and `x-participant-key-id`. It builds those
headers itself, so caller-supplied values are never forwarded. Internal services
trust these headers, so they must not be publicly reachable.

The gateway validates create and confirm payloads before proxying. Unknown
fields, invalid amounts/currency/expiry, and over-length strings return `400`;
JSON bodies above `REQUEST_BODY_LIMIT` return `413`.

`NONCE_STORE` is required: use `memory` for a single local gateway or `redis`
with `REDIS_URL` for shared replay protection. Production refuses to start with
the in-memory store. Redis entries are created with `SET NX PX` and expire
automatically, so replay attempts cannot refresh their TTL.

Run Redis with `appendonly yes`, `appendfsync always`, and
`maxmemory-policy noeviction` (see `docker-compose.yml`). If Redis is full or
unavailable, the gateway fails closed with `503` rather than evicting nonces or
accepting a replay.

The identity service serves `GET /signing-keys/{clientId}/{keyId}` from the
public-key records in `IDENTITY_SIGNING_KEYS`, with `ETag` and `Cache-Control`
headers. Unknown keys return `404`; the gateway fails closed when the identity
service is unavailable.

It also exposes `POST /signing-keys/{clientId}/{keyId}/revoke` only when
`IDENTITY_ADMIN_TOKEN` is set. The request must send
`Authorization: Bearer <token>`. The endpoint marks the key `REVOKED` and
publishes the invalidation event. This is an internal operator endpoint, not a
business-facing key API; the key registry is still in memory and resets on
restart.

Calls to `payment-service` have a timeout and a per-process circuit breaker. A
timeout returns `504`; an open circuit returns `503`; both include `Retry-After`.
Consecutive `5xx`/timeout failures open the circuit, and a single probe after the
cooldown decides whether to close it. `4xx` responses do not count as failures.
The gateway never retries `POST` requests automatically; clients retry with the
same idempotency key and a fresh timestamp, nonce, and signature.

After signature verification, the gateway rate-limits each verified `clientId`
with a token bucket. Each protected route consumes two buckets atomically: a
global per-client bucket and a route-specific bucket. If the route bucket is
empty, only that route returns `429`; if the global bucket is empty, every route
for that client returns `429`. Failed signature attempts use a separate bucket
keyed by request IP. Responses include `RateLimit-Limit`, `RateLimit-Remaining`,
and `RateLimit-Reset`; `429` responses also include `Retry-After`.

The rate-limit store uses the same Redis instance as nonce storage when
`RATE_LIMIT_STORE` is unset and `NONCE_STORE=redis`. The Lua script reads all
bucket keys and consumes them only if every bucket has a token, so a rejected
request cannot spend a global token. In-memory counters are for a single local
gateway only.

To register a new route-specific policy, add `@RateLimit('policy-name')` to the
controller method and add `policy-name` to `ROUTE_POLICY_DEFINITIONS` in
`rate-limit.policy.ts` with its limit and window. Protected routes without a
route policy still consume the global bucket.

## Telemetry

Every service starts the shared `@app/telemetry` library before Nest loads.
Logs are OTel log records exported over OTLP to the Collector, with traces from
HTTP auto-instrumentation. Outside production the same records are also written
to stdout as one JSON object per line for local inspection. The language-neutral
contract is in [`contracts/telemetry/v1`](../contracts/telemetry/v1/README.md).
For day-to-day usage, see
[`docs/telemetry-cheatsheet.md`](../docs/telemetry-cheatsheet.md).

Run the local Collector with:

```bash
docker compose up otel-collector
```

Telemetry environment variables:

- `OTEL_EXPORTER_OTLP_ENDPOINT` — Collector HTTP endpoint, default `http://localhost:4318`.
- `OTEL_TRACES_SAMPLE_RATE` — root trace sample rate, default `1` locally and `0.1` in production.
- `OTEL_LOGS_STDOUT` — set `true` to keep JSON stdout logs in production.
- `LOG_LEVEL` — minimum application log level: `trace`, `debug`, `info`, `warn`, `error`, or `fatal`.
- `OTEL_SDK_DISABLED` — set `true` to disable telemetry entirely.

Request and correlation IDs come from `x-request-id` and `x-correlation-id`
(UUID v4), or are generated when absent. Both are returned in the response and
propagated to downstream services through W3C baggage, alongside the W3C
`traceparent` header injected by OTel. Never log signatures, nonces,
authorization headers, cookies, raw bodies, OTPs, or tokens; the SDK redacts
them before export and the Collector redacts again.
