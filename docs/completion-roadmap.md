# Payment Network — Where We Are and What Comes Next

A step-by-step plan to take the current repository to the MVP described in
`prd-payment_netwoek.txt` and `docs/microservices-architecture-plan.md`.

Status date: 2026-11-26

---

## 1. Where we are now

### Verified baseline

| Check | Command | Result |
| --- | --- | --- |
| Unit / HTTP specs | `npm test` | 13 files, 23 tests passing |
| End-to-end specs | `npm run test:e2e` | 2 files, 4 tests passing |
| Build all services | `npm run build:services` | All 8 services build |
| Lint | `npm run lint` | Passes |

### What exists

Eight independently buildable NestJS applications are scaffolded and wired in
`nest-cli.json` / `package.json`:

| Service | Port | Implemented today |
| --- | --- | --- |
| `api-gateway` | 3001 | `GET /health`; create intent; confirm intent; create authorization session; request/correlation ID middleware |
| `identity-service` | 3002 | `GET /health` only |
| `payment-service` | 3003 | `GET /health`; create/confirm intent; authorization session; authorization callback; in-memory idempotency; basic state transitions |
| `bank-integration-service` | 3004 | `GET /health`; adapter registry (SANDBOX only); authorization sessions; approve/decline; authorize payment; callback intake |
| `sandbox-bank` | 3005 | `GET /health`; in-memory sandbox bank: sessions, customer authorization page with per-session OTP (TTL, attempt limit, resend), approve/decline, authorize, idempotent results, callback to network |
| `notification-service` | 3006 | `GET /health` only |
| `reconciliation-service` | 3007 | `GET /health` only |
| `audit-service` | 3008 | `GET /health` only |

A working **sandbox payment flow** exists end to end:
create intent → create authorization session → customer approves/declines in the
sandbox bank → bank callback stores the authorization reference → confirm →
bank authorizes → payment service maps the result to
`APPROVED` / `DECLINED` / `UNKNOWN`. Covered by `test/sandbox-payment.e2e-spec.ts`.

### What is *not* built

This is a functional **prototype**, not the MVP. The biggest gaps:

- **No persistence.** All payment, attempt, session, and idempotency state lives
  in `Map` objects inside each process. A restart loses everything. There is no
  PostgreSQL, no ORM, no migrations, no test database.
- **Partial request signing.** The `api-gateway` verifies Ed25519 signatures with
  cached public-key lookup and nonce replay protection, and fails closed when
  the identity service cannot answer. The identity key registry, participant
  onboarding, key rotation/revocation, and shared (Redis) nonce store do not
  exist yet.
- **No event bus or outbox.** Everything is synchronous HTTP. There is no Kafka /
  Redpanda, no outbox worker, no inbox, no retry, no dead-letter handling.
- **No webhooks.** The notification service is a health endpoint. No signed
  business webhooks, retries, backoff, or delivery records.
- **No reconciliation or audit.** Both are health-only stubs. `UNKNOWN` payments
  are never polled or resolved.
- **No real bank.** `sandbox-bank` is an in-memory sandbox, not a MiniBank
  integration. There is no second adapter, no `getPaymentStatus`, no
  `reversePayment`.
- **Missing PRD endpoints.** No `GET /v1/payment-intents/{id}`, no `cancel`, no
  reversal.
- **No infrastructure.** No `docker-compose`, no `.env.example`, no CI, no
  observability, no rate limiting, no KMS/HSM.
- **Starter leftovers.** Root `src/` is the Nest "Hello World" app and `dist/` is
  stale build output; `README.md` is still the Nest template.

### Architecture reality vs. the plan

`docs/microservices-architecture-plan.md` specifies **gRPC + mTLS for synchronous
calls and Kafka/Redpanda for durable workflows**. The code currently uses plain
HTTP between services and no broker at all. This is the first decision to lock
down (see Step 0).

---

## 2. Gap analysis against the PRD

| PRD area | Current state | Work required |
| --- | --- | --- |
| §7 Payment flow | Happy path in memory | Persist state; make confirm asynchronous with `202`; idempotent attempts |
| §8 Payment states | `CREATED/PENDING_BANK/APPROVED/DECLINED/UNKNOWN` set, but no history and no `REVERSED` | State-machine guard, history table, reversal |
| §9 Business API | Create/confirm/session only; strict DTO validation and body limits in gateway | Add `GET`, `cancel` |
| §9 Bank adapter contract | `authorizePayment` only | Add `getPaymentStatus`, `reversePayment`; versioned request/response; error taxonomy |
| §9 Business webhooks | None | Notification service: signed events, retries, DLQ |
| §10 Auth & signing | Gateway verifies Ed25519; identity serves env-seeded public keys; Redis nonces with explicit memory mode | Key rotation/revocation |
| §11 Data model | None | PostgreSQL schemas for all services |
| §12 Consistency | In-memory; no outbox | Transactional outbox + inbox + `SKIP LOCKED` worker |
| §13 Module structure | Services exist but 4 are empty | Fill identity, notification, reconciliation, audit |
| §14 Notifications | None | Full webhook delivery subsystem |
| §15 Observability | Health only | Structured logs, metrics, traces, readiness, alerts |
| §16 Security | None | Rate limits, KMS/HSM, mTLS, encryption, least privilege |
| §17 Acceptance criteria | ~3 of 11 met | See checklist in Step 11 |
| §18 Delivery plan | Phase 2 partially done | Execute Steps 0–12 below |
| §19 Open decisions | Unresolved | Resolve before production |

---

## 3. Decisions to make before writing code

Resolve these first; they change the shape of everything downstream.

1. **Internal transport.** Keep HTTP for now (simplest, already working) and add
   gRPC/mTLS later, or adopt gRPC now. *Recommendation: keep HTTP for the MVP,
   document the deviation in the plan, and add mTLS + gRPC when a service needs
   independent scaling.* Do not build two transports.
2. **Persistence library.** Pick one and use it in every service: Prisma, Drizzle,
   or TypeORM. *Recommendation: Prisma per service* — clean migrations, strong
   typing, works with ESM. Each service gets its own schema/database.
3. **Broker.** Redpanda (Kafka-compatible, easy local run) or Postgres-backed
   outbox only for the MVP. *Recommendation: start with Postgres outbox +
   `SKIP LOCKED`; add Redpanda when fan-out is needed.*
4. **Customer authorization mechanism** (PRD §19). The sandbox uses approve/decline
   sessions. Decide the real payer-token/mandate contract before the real MiniBank
   adapter.
5. **Settlement boundary** (PRD §19). Decide whether MiniBank credits the merchant
   account or a bank-owned settlement account. Reject cross-bank movement until
   settlement is designed.
6. **Key management** (PRD §19). Decide KMS/HSM provider for network private keys.
7. **Currencies and minor units** (PRD §19). Lock the first supported set.

Record these as ADRs under `docs/adr/` so later work does not re-litigate them.

---

## 4. Step-by-step roadmap

Each step lists what to build, where, and how to know it is done. Steps are
ordered by dependency. Do not start a step before its blockers are complete.

### Step 0 — Baseline hygiene (½ day)

**Blockers:** none.

- Delete the root starter app (`src/`, `dist/`) or repurpose `src/` as a shared
  library. Keep `nest-cli.json` projects intact.
- Rewrite `README.md` for this project: purpose, architecture diagram link,
  service ports, how to run the sandbox flow, how to run tests.
- Add `.env.example` documenting every environment variable:
  `PORT`, `PAYMENT_SERVICE_URL`, `BANK_INTEGRATION_SERVICE_URL`,
  `SANDBOX_BANK_URL`, `NETWORK_CALLBACK_URL`, `PUBLIC_URL`,
  `BANK_ADAPTER_TIMEOUT_MS`, `NETWORK_CALLBACK_TIMEOUT_MS`, plus new DB/broker/
  key variables.
- Add `.gitignore` entries for `dist/`, `.env`, coverage, `*.tsbuildinfo`.
- Add `docs/adr/0001-internal-transport.md` and the other decision records.

**Done when:** a new contributor can clone, `npm install`, read the README, and
run the sandbox flow without guessing.

### Step 1 — Local infrastructure and database foundation (2–3 days)

**Blockers:** Step 0 decision on persistence and broker.

- Add `docker-compose.yml` with:
  - PostgreSQL 16 (one database per service, or one cluster with separate
    schemas and roles).
  - Redpanda (if adopting a broker).
  - Redis (rate limits, nonce cache — not a source of truth).
- Add a migration tool and a `test` database per service.
- Add `prisma/schema.prisma` (or equivalent) to each service that owns data.
- Add a database module/provider and a health check that pings the DB.
- Add `npm run db:migrate`, `db:reset`, `db:seed` scripts.

**Done when:** every data-owning service starts against Postgres, migrations
apply cleanly, and a fresh DB can be created from scratch in CI.

### Step 2 — Identity service: participants, keys, replay protection (4–5 days)

**Blockers:** Step 1.

Schema:
- `participants` (id, type: business/bank/operator, name, status).
- `integrations` (participant_id, capabilities, webhook_url, status).
- `signing_keys` (participant_id, key_id, public_key, algorithm, status
  active/retiring/revoked, valid_from, valid_to).
- `request_nonces` (participant_id, nonce, timestamp, expires_at) with a unique
  constraint and a cleanup job.

Endpoints / behavior:
- Operator-only onboarding: register participant, register public key with
  proof-of-possession (participant signs a challenge), rotate key (overlap
  window), revoke key.
- Internal key lookup used by the gateway: `GET` public key metadata by
  `client_id` + `key_id`.
- Publish `integration.changed.v1` so other services can project key metadata.

**Done when:** a participant can be onboarded with a real Ed25519 key, keys can
rotate and revoke, and a lookup returns the correct active key.

### Step 3 — Signature verification and request security (3–4 days)

**Blockers:** Steps 2.

- Add a shared signature module (library, not a service):
  - Parse `client_id`, `key_id`, `timestamp`, `nonce`, `signature` headers.
  - Verify Ed25519 over `method + path + timestamp + nonce + SHA-256(body)`.
  - Reject stale timestamps (configurable window, e.g. 5 min).
  - Reject reused nonces (identity service store or Redis).
  - Reject revoked/retired keys outside the overlap window.
- Apply as a guard in `api-gateway` on every `/v1/*` route.
- Propagate the authenticated participant identity downstream.
- Add rate limiting on payment creation and signature verification endpoints.
- Never log signatures, tokens, or full sensitive bodies.

**Done when:** a valid signature is accepted, and invalid/stale/replayed
signatures are rejected with a clear 401/403. Add tests for all three cases.

### Step 4 — Payment service: persistence and state machine (5–7 days)

**Blockers:** Steps 1, 3.

Schema:
- `payment_intents` (payment_id, merchant_id, amount, currency, order_ref,
  status, expiry, authorization refs, timestamps).
- `payment_attempts` (attempt_id, payment_id, bank_id, attempt_number,
  request/response refs, status, failure_code, timestamps).
- `payment_state_history` (payment_id, from_status, to_status, reason, actor,
  timestamp).
- `idempotency_records` with unique `(merchant_id, idempotency_key)`.
- `outbox_events`, `inbox_events`.

Behavior:
- Replace all in-memory `Map`s with repositories.
- Enforce allowed transitions:
  `CREATED → PENDING_BANK → APPROVED | DECLINED | UNKNOWN`,
  `UNKNOWN → APPROVED | DECLINED`, `APPROVED → REVERSED`.
- Write state change + history + outbox event in **one transaction**.
- Idempotent create keyed by `(merchant_id, idempotency_key)`; return the
  original result on repeat, 409 on mismatched payload.
- Add `GET /v1/payment-intents/{paymentId}` (gateway + payment service).
- Add `POST /v1/payment-intents/{paymentId}/cancel` with explicit rules for which
  states can be cancelled and how cancel races with authorization.
- Add expiry handling (a sweeper or lazy check) and `PAYMENT_EXPIRED`.
- Never report `APPROVED` without a bank reference and signed bank result.

**Done when:** restarting the service preserves payments; repeated requests do
not create duplicate debits; illegal transitions are rejected; state history is
recorded.

### Step 5 — Outbox worker and event bus (4–5 days)

**Blockers:** Step 4.

- Implement an outbox publisher that selects rows with `FOR UPDATE SKIP LOCKED`,
  publishes, and marks them sent.
- Define the event envelope: event ID, type, schema version, producer, timestamp,
  payment ID, correlation ID, causation ID, trace ID, idempotency key, payload.
- Topics from the plan: `payment.authorization.requested.v1`,
  `bank.authorization.result.v1`, `payment.status.changed.v1`,
  `payment.unknown.detected.v1`, `bank.status.query.requested.v1`,
  `bank.status.result.v1`, `payment.reversal.requested.v1`, `audit.event.v1`,
  `integration.changed.v1`.
- Partition payment events by `payment_id`.
- Implement an inbox consumer pattern: insert event ID, ignore duplicates, apply
  change, emit outbox events, commit, ack.
- Change confirm to return `202 Accepted` with the current state; process the
  bank result asynchronously.

**Done when:** a confirm returns `PENDING_BANK` immediately, the outbox delivers
the authorization command, the result flows back, and replaying an event is a
no-op.

### Step 6 — Bank Adapter Gateway and adapters (6–8 days)

**Blockers:** Steps 4, 5.

- Define a **versioned** adapter contract:
  `authorizePayment`, `getPaymentStatus`, `reversePayment`.
  Requests carry network payment ID, attempt ID, idempotency key, correlation ID,
  signed timestamp; responses carry outcome, bank reference, decline code, bank
  timestamp.
- Define the full error taxonomy (PRD §8 codes plus timeout/unknown classes).
- Persist adapter operations and idempotency records in the adapter database.
- Keep `bank-integration-service` as the gateway; move the current sandbox logic
  into a **fake bank adapter**.
- Build the **real MiniBank adapter**: signed HTTPS calls, response mapping,
  timeout → `UNKNOWN`.
- Add contract tests that run against every adapter implementation.

**Done when:** a second adapter can be registered without touching payment-domain
code, and both pass the same contract suite.

### Step 7 — Notification service: signed webhooks (4–5 days)

**Blockers:** Steps 2, 5.

- Consume `payment.status.changed.v1`.
- Emit `payment.approved`, `payment.declined`, `payment.pending`,
  `payment.reversed` with stable event IDs, payment ID, occurred-at, payload.
- Sign deliveries with the participant key model.
- Persist `webhook_deliveries` and attempts; retry with exponential backoff;
  cap retries; move to dead-letter state.
- Record response status and latency.
- Require and document consumer deduplication by event ID.
- Add webhook URL verification during onboarding.

**Done when:** a business receives a signed webhook, a failed delivery is retried
and visible, and a dead-lettered delivery is queryable.

### Step 8 — Reconciliation service (3–4 days)

**Blockers:** Steps 5, 6.

- Create work items for `UNKNOWN` payments.
- Poll the bank through the adapter contract on a defined schedule with a maximum
  age.
- Resolve `UNKNOWN` only from a signed bank result; otherwise escalate to an
  operational state. Never guess.
- Handle concurrent results idempotently.
- Produce mismatch reports between network attempts and bank references.
- Expose operational metrics and alerts.

**Done when:** a bank timeout produces `UNKNOWN`, reconciliation polls the bank,
and the payment resolves or escalates — with an audit trail.

### Step 9 — Audit service (2–3 days)

**Blockers:** Steps 2–8 (all services emit audit events).

- Consume `audit.event.v1` from every service.
- Append-only storage: actor, participant, request ID, payment ID, attempt ID,
  event type, outcome, metadata.
- Enforce immutability and retention policy.
- Add a read/query API for operators.

**Done when:** auth, payment transitions, integration actions, bank operations,
and webhook attempts are all queryable and immutable.

### Step 10 — Observability and operations (3–4 days)

**Blockers:** Steps 1–9.

- Structured logs with request ID, payment ID, participant ID, attempt ID.
- Metrics for approval/decline/pending/unknown/reversal/webhook rates, bank
  latency, timeout rate, webhook retry rate.
- Distributed trace propagation (OpenTelemetry) through HTTP/gRPC and events.
- Health, liveness, and readiness checks including Postgres and worker status.
- Alerts for growing `UNKNOWN`, failed webhooks, reconciliation mismatches.
- Register `ObserveModule` in the services per `AGENTS.md` (or set
  `OBSERVE_APP_KEY`/`OBSERVE_APP_SECRET`).
- Add a CI pipeline: install → lint → unit → build → e2e → migrations.

**Done when:** a failing payment can be traced end to end from the dashboard, and
CI blocks merges on red.

### Step 11 — Testing and MVP acceptance (ongoing, 5+ days)

**Blockers:** Steps 0–10.

Add the missing test layers:
- Unit: state machine, validation, signature verification, idempotency.
- Integration: repositories against a real Postgres.
- Contract: every bank adapter against the same suite.
- E2E: approved, declined, unknown→reconciled, webhook retry, cancel, reverse.
- Failure injection: bank timeout, duplicate callbacks, replayed signatures,
  stale timestamps.

Run the PRD §17 acceptance checklist:

- [ ] Registered business creates an intent with a valid signature.
- [ ] Invalid, stale, or replayed signature is rejected.
- [ ] A valid MiniBank payment routes to the MiniBank adapter.
- [ ] MiniBank approves only when active, authorized, correct currency, sufficient
      balance.
- [ ] Approved payment produces exactly one debit and one ledger movement.
- [ ] Repeated idempotency key returns the original result without another debit.
- [ ] Business receives a signed approval/decline webhook.
- [ ] Failed webhook delivery is retried and visible.
- [ ] Bank timeout produces `UNKNOWN` and triggers reconciliation.
- [ ] Payment state changes and integration actions are auditable.
- [ ] No balance table exists; the network cannot modify a bank balance.
- [ ] A second sandbox bank adapter is added without changing payment-domain
      behavior.

**Done when:** every box is checked and covered by an automated test.

### Step 12 — Security hardening and production readiness (3–5 days)

**Blockers:** Step 11.

- Move network private keys to KMS/HSM; never store private keys in Postgres.
- Encrypt participant secrets and sensitive references at rest.
- Add mTLS for bank connections and service-to-service auth.
- Apply least-privilege database roles and API scopes.
- Enforce rate limits and replay protection everywhere.
- Add immutable audit retention per jurisdiction.
- Resolve PRD §19 open decisions and record them as ADRs.
- Add a runbook for key compromise, DLQ drain, and reconciliation escalation.

**Done when:** a security review finds no plaintext secrets, no unsigned inbound
paths, and no unscoped operator access.

---

## 5. Suggested order at a glance

```
Step 0  Baseline hygiene
Step 1  Infra + Postgres + migrations
Step 2  Identity: participants, keys, nonces
Step 3  Signatures + replay protection in gateway
Step 4  Payment persistence + state machine
Step 5  Outbox + event bus
Step 6  Adapter contract + fake bank + real MiniBank
Step 7  Notification: signed webhooks + retries
Step 8  Reconciliation: UNKNOWN resolution
Step 9  Audit: append-only events
Step 10 Observability + CI
Step 11 Testing + PRD acceptance checklist
Step 12 Security hardening + production readiness
```

**Immediate next three actions:**
1. Complete Step 0 (clean starter, README, `.env.example`, ADRs for transport and
   persistence).
2. Stand up Step 1 (`docker-compose` with Postgres + migration tooling).
3. Start Step 2 by adding the identity schema and participant/key onboarding.

---

## 6. Known risks if the order is ignored

- Building webhooks before the outbox means no durable delivery guarantees.
- Building the real MiniBank adapter before the adapter contract is versioned
  means a second bank cannot be added without changing payment code.
- Adding signatures after persistence means every stored record needs a
  merchant identity backfill.
- Treating `UNKNOWN` as `DECLINED` anywhere violates the core reliability rule
  and risks double debits.
