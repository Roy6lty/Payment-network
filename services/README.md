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
`SIGNING_KEY_CACHE_TTL_MS` (default `60000`).

Gateway environment variables:

- `IDENTITY_SERVICE_URL` — identity service base URL, default `http://localhost:3002`.
- `IDENTITY_SERVICE_TIMEOUT_MS` — key lookup timeout, default `2000`.
- `SIGNING_KEY_CACHE_TTL_MS` — positive cache lifetime, default `60000`.
- `SIGNING_KEY_NEGATIVE_CACHE_TTL_MS` — unknown-key cache lifetime, default `2000`.
- `SIGNING_KEY_CACHE_MAX_ENTRIES` — cache size bound, default `10000`.
- `SIGNATURE_MAX_SKEW_MS` — allowed clock skew, default `300000`.

After a request verifies, the gateway forwards the participant to downstream
services as `x-participant-id` and `x-participant-key-id`. It builds those
headers itself, so caller-supplied values are never forwarded. Internal services
trust these headers, so they must not be publicly reachable.

The nonce store is currently in-memory, which is correct for a single gateway
instance. Before running multiple gateway replicas, move it to Redis so nonces
are shared. The identity service does not implement `/signing-keys` yet, so a
live gateway fails closed until that endpoint exists; the tests inject a stub
resolver.
