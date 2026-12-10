The flow today
1. Business → API Gateway
POST /v1/payment-intents
- Have: api-gateway assigns/forwards x-request-id + x-correlation-id, forwards create/confirm/session to payment-service over HTTP (services/api-gateway/src/payment-service.client.ts).
- Missing: Ed25519 signature verification, participant identity, rate limiting, DTO validation (ValidationPipe), and GET/cancel endpoints. The gateway trusts every caller.
2. Payment Service creates the intent
- Have: validates integer minor-unit amount, 3-letter currency, order id, idempotency key, future expiry; normalizes bankCategory (default SANDBOX); idempotent by key (same payload → same intent, different → 409); status CREATED (payment-intent.service.ts:37).
- Missing: PostgreSQL, unique (merchant_id, idempotency_key) (no merchant identity yet), state history, outbox, expiry sweeper, GET /v1/payment-intents/{id}. All state is in a Map and dies on restart.
3. Create authorization session
Gateway → payment-service → bank-integration-service → sandbox-bank.
- Have: payment-service checks intent state/expiry and caches authorizationSessionId (:62-108); bank-integration routes via BankAdapterRegistry (only SANDBOX) → SandboxBankAdapter → HTTP; sandbox-bank creates auth_<uuid>, PENDING, authorizationUrl = PUBLIC_URL/authorize/{id}, and issues the OTP challenge.
- Missing: persistence; request signing / mTLS to the bank; a real MiniBank adapter and a second fake adapter; adapter operation/idempotency records; routing metadata from the identity layer.
4. Customer authorizes at the bank
GET/POST /authorize/{sessionId} on sandbox-bank.
- Have: HTML page with amount/merchant/expiry, Approve/Decline, optional OTP, Resend; per-session OTP generated, hashed, console-delivered, TTL-capped, attempt-limited, one-time; on success sets AUTHORIZED/DECLINED, creates authref_<uuid>, indexes by reference, then POSTs the callback.
- Missing: real customer login/consent, real OTP delivery, CSRF protection, rate limiting, signed callback. Also a correctness issue: state is changed before the callback; if the callback fails, the page shows an error but the bank already authorized (sandbox-bank.service.ts notifyNetwork).
5. Bank callback → network
sandbox-bank → bank-integration /authorization-callbacks → payment-service /authorization-callback.
- Have: validation and forwarding; payment-service checks the session matches and stores authorizationReference/`author
+ Thought: 40.0s
End-to-end walkthrough
The flow as designed
Business → API Gateway (verify signature) → Payment Service (intent + state + outbox)
        → Bank Adapter Gateway → Bank Adapter → Bank (authorize/debit/ledger)
        → result → Payment Service → Notification → signed webhook to Business
UNKNOWN → Reconciliation → bank status query
All actions → Audit
Here is each stage, what exists, and what is missing.
1. Onboarding & identity
Have: nothing. identity-service is GET /health only (services/identity-service/src/app.controller.ts).
Missing: participants, integrations, signing keys, key rotation, nonce store, onboarding/proof-of-possession, capability discovery, webhook URL verification.
Impact: the gateway cannot know who is calling. Every request is anonymous.
2. Authentication & signing
Have: nothing. api-gateway accepts every request; only request/correlation IDs are added (request-context.middleware.ts).
Missing: client_id / key_id / timestamp / nonce / signature headers, Ed25519 verification, replay protection, rate limiting, mTLS.
Impact: no trust boundary. Anyone can create/confirm payments. Bank callbacks are also unauthenticated.
3. Create payment intent
Have: works.
- POST /v1/payment-intents → gateway → payment service (payment-intent.service.ts:37)
- Validates amount (integer > 0), 3-letter currency, order ID, idempotency key, future expiry
- Idempotent create, returns CREATED, no debit
- Status: in-memory Map
Missing:
- Persistence
- Idempotency keyed by (merchant_id, idempotency_key) — currently keyed only by idempotencyKey, so merchants collide
- Merchant identity (no auth)
- GET /v1/payment-intents/{id}
- POST /v1/payment-intents/{id}/cancel
- State history, expiry sweeper
4. Create authorization session
Have: works end to end.
- gateway → payment service → BankAdapterClient → bank-integration-service → registry → SandboxBankAdapter → sandbox-bank
- Sandbox bank creates auth_<uuid>, status PENDING, returns authorizationUrl
- Payment service stores authorizationSessionId and caches the session (payment-intent.service.ts:106-107)
Missing:
- Persistence (session lost on restart)
- Any adapter other than SANDBOX
- approve/decline/get bypass the registry (authorization-session.service.ts:24-42)
- No request signing to the bank
5. Customer authorization page
Have: solid sandbox implementation.
- GET/POST /authorize/{sessionId} HTML page
- Per-session OTP: random 6-digit, SHA-256 stored, console-delivered, TTL, attempt limit, one-time use, resend
- Approve/Decline updates the session and generates authref_<uuid>
Missing (by design/realism):
- No real customer identity/login before authorizing
- No binding of the mandate to merchant/amount/currency/expiry/one-time use beyond session checks
- OTP is sandbox-only; real bank owns this
6. Authorization callback (bank → network)
Have: works.
- sandbox-bank → POST /authorization-callbacks on bank-integration-service → payment-service /authorization-callback (recordAuthorizationCallback, payment-intent.service.ts:114)
- Validates session ID, status, reference, and stores the reference on the intent
Missing / risky:
- Unauthenticated callback — anyone can post a reference
- No retry — sandbox bank changes state, then calls the network; if the callback fails it throws 503 but the state already changed (sandbox-bank.service.ts notifyNetwork)
- Race: callback could arrive before the payment service has stored the session
- No persistence
7. Confirm & attempt
Have: works.
- gateway → payment service confirm
- Validates reference, expiry, and that it matches the bank-delivered reference
- Creates a PENDING_BANK attempt, calls the bank, applies the result synchronously
- Returns APPROVED / DECLINED / UNKNOWN
Missing:
- Persistence (attempt lost on restart)
- State-machine enforcement + history (applyBankResult writes status directly)
- REVERSED state and reversal flow
- Async confirmation (202 + event) if you adopt the plan's design
- No outbox: state change and "notify bank" are not atomic
8. Bank authorization
Have: sandbox bank validates session state, expiry, amount/currency/order, and is idempotent by paymentId.
Missing:
- Real MiniBank adapter
- Second fake adapter
- getPaymentStatus and reversePayment in the adapter contract (bank-adapter.types.ts:8)
- Accounts, balances, ledger → cannot test INSUFFICIENT_FUNDS, ACCOUNT_NOT_ACTIVE, PAYMENT_LIMIT_EXCEEDED, CURRENCY_NOT_SUPPORTED
- Full decline taxonomy (only 4 codes exist)
- Versioned contract, adapter-level idempotency records
9. Result handling
Have: mapping works; APPROVED without a bank reference becomes UNKNOWN (payment-intent.service.ts applyBankResult).
Missing: persistence, state history, event emission, audit.
10. Notifications
Have: nothing. notification-service is health-only.
Missing: signed webhooks (payment.approved/declined/pending/reversed), stable event IDs, retries with backoff, DLQ, delivery records, consumer dedup contract.
Impact: the business only gets the synchronous confirm response — if it drops the connection, the result is lost.
11. Reconciliation
Have: nothing. reconciliation-service is health-only.
Missing: UNKNOWN work items, polling schedule, max age, signed-result-only resolution, operational escalation, mismatch reports.
Impact: a bank timeout leaves the payment UNKNOWN forever.
12. Audit
Have: nothing. audit-service is health-only.
Missing: append-only audit intake, actor/participant/payment/attempt metadata, immutability, retention.
13. Observability & infrastructure
Have: GET /health per service, request/correlation IDs, Nest default logs.
Missing: structured logs with payment/attempt IDs, metrics, traces, readiness checks, alerts, CI, docker-compose, .env.example, Postgres, broker, rate limiting.
Cross-cutting gaps
Area	State
Persistence	None — everything in Maps
Eventing	None — synchronous HTTP only
Auth/signing	None
Adapter contract	2 of 3 methods; sandbox only
State machine	Partial checks, no history, no REVERSED
Reliability	No outbox/inbox, no retry, no DLQ
Tests	Strong happy-path/decline/OTP; missing auth, persistence, unknown, webhooks, contract
What to work on next
P0 — Foundation (do first)
1. Lock decisions (ADR): HTTP vs gRPC internally; Prisma/Drizzle/TypeORM; Postgres-outbox-first vs Redpanda.
2. Postgres + migrations + docker-compose + test DB.
3. Payment service persistence + real state machine: payment_intents, payment_attempts, payment_state_history, idempotency_records keyed by (merchant_id, idempotency_key), plus GET and cancel.
P1 — Trust boundary
4. Identity service: participants, integrations, keys, nonces, rotation.
5. Gateway signature verification + replay protection + rate limits.
6. Authenticate bank callbacks (signature or shared secret/mTLS) and add callback retry.
P2 — Adapter completeness
7. Version the adapter contract; add getPaymentStatus and reversePayment.
8. Add a second fake adapter + real MiniBank adapter + contract tests.
P3 — Reliability & ops
 9. Outbox worker + inbox (state change and events atomic).
10. Notification service (signed webhooks, retries, DLQ).
11. Reconciliation service (UNKNOWN polling + escalation).
12. Audit service.
13. Observability + CI.
P4 — Hardening
14. mTLS, KMS/HSM, encryption at rest, retention, least privilege.
15. Run the PRD §17 acceptance checklist as automated tests.
Immediate next three actions
1. Write the two ADRs (transport, persistence) and add docker-compose + Postgres.
2. Move payment_intents/payment_attempts/idempotency into Postgres with a real state machine.
3. Add GET + cancel to gateway and payment service, then start identity/signing.
The single biggest risk today: nothing survives a restart, and nothing is authenticated. Persistence and signing are the two unlocks; everything else builds on them.
Want me to start with the persistence foundation (P0) or the identity/signing layer (P1)?
