# Payment persistence, idempotency, and lifecycle

**Status:** ready-for-agent (spec)
**Date:** 2026-12-10
**ADR:** [ADR-0002 — Persistence and SQL tooling](../../docs/adr/0002-persistence-and-sql-tooling.md),
[ADR-0003 — Database topology and recovery](../../docs/adr/0003-database-topology-and-recovery.md)
**Roadmap:** `docs/completion-roadmap.md` Step 4 (P0)

## Summary

Replace the in-memory state in `payment-service` with PostgreSQL, enforce a real
payment state machine with history, scope idempotency to the authenticated
merchant, and add read/cancel endpoints through the `api-gateway`. The existing
sandbox happy path must keep working.

## Problem

`payment-service` keeps intents, attempts, authorization sessions, and
idempotency in `Map`s (`services/payment-service/src/payment-intent.service.ts`).
A restart loses every payment. There is no state history, no `REVERSED` state, no
expiry outcome, idempotency is keyed only by `idempotencyKey` (merchants
collide), and there is no `GET` or `cancel`. Everything downstream — outbox,
webhooks, reconciliation, audit — assumes persisted payment state exists.

## Goal

A payment created, authorized, and confirmed before a restart is still present,
correct, and queryable afterward; repeated requests never duplicate a debit;
illegal transitions are rejected; and every transition is recorded.

## Decisions

- **Storage/tooling:** PostgreSQL + sqlc + `sqlc-gen-typescript` +
  `postgres.js` for queries, with **Prisma Migrate** as the migration engine
  (no Prisma Client at runtime). See ADR-0002.
- **Topology:** one PostgreSQL 16 cluster; `payment-service` owns the `payment`
  database and its own role. No cross-database access. See ADR-0003.
- **Recovery:** production uses PITR (continuous WAL archiving + base backups)
  because migrations are forward-only; PITR is configured in `infra/`, not the
  dev stack. See ADR-0003.
- **Schema changes:** expand/contract only; app rollback must stay safe without
  a down migration.
- **Merchant identity:** the gateway-verified `x-participant-id` (`clientId`)
  is the `merchant_id`. `payment-service` trusts it because it is only reachable
  through the gateway; unsigned callers never reach it.
- **Idempotency:** unique `(merchant_id, idempotency_key)`. Repeat with the same
  normalized payload returns the original intent; different payload → `409`.
- **Transactions:** status change + state-history row + outbox row are written in
  one transaction. No outbox **publisher** in this feature (next feature).
- **Confirm stays synchronous** for now; moving to `202` + events is deferred to
  the outbox feature.
- **Time:** all timestamps UTC; monetary values integer minor units.

## Data model (payment database)

```sql
-- payment_intents
payment_id            text primary key,
merchant_id           text not null,
amount                bigint not null check (amount > 0),
currency              char(3) not null,
merchant_order_id     text not null,
status                text not null,
expires_at            timestamptz not null,
bank_category         text not null,
payer_token_ref       text,
authorization_session_id text,
authorization_reference  text,
authorization_status     text,
authorization_decline_code text,
transaction_id        text,
bank_reference        text,
decline_code          text,
bank_timestamp        timestamptz,
created_at            timestamptz not null default now(),
updated_at            timestamptz not null default now()

-- payment_attempts
attempt_id            text primary key,
payment_id            text not null references payment_intents(payment_id),
attempt_number        integer not null,
status                text not null,
authorization_reference text not null,
transaction_id        text,
bank_reference        text,
decline_code          text,
bank_timestamp        timestamptz,
created_at            timestamptz not null default now(),
updated_at            timestamptz not null default now(),
unique (payment_id, attempt_number)

-- payment_state_history  (append-only)
id                    bigserial primary key,
payment_id            text not null references payment_intents(payment_id),
from_status           text,
to_status             text not null,
reason                text,
actor                 text,
created_at            timestamptz not null default now()

-- idempotency_records
merchant_id           text not null,
idempotency_key       text not null,
payment_id            text not null references payment_intents(payment_id),
request_fingerprint   text not null,
created_at            timestamptz not null default now(),
primary key (merchant_id, idempotency_key)

-- outbox_events  (write-only in this feature)
event_id              uuid primary key,
type                  text not null,
schema_version        integer not null,
producer              text not null,
payment_id            text,
correlation_id        text,
causation_id          text,
trace_id              text,
idempotency_key       text,
payload               jsonb not null,
created_at            timestamptz not null default now(),
published_at          timestamptz
```

Constraints: unique `payment_id`; unique `(merchant_id, idempotency_key)`; a
`CHECK` on `status` values; `currency` normalized to upper-case 3 letters.
Payment-state transitions are validated in the service and written atomically
with their history row.

## State machine

```
CREATED -> PENDING_BANK -> APPROVED
                        -> DECLINED
                        -> UNKNOWN
UNKNOWN -> APPROVED | DECLINED
APPROVED -> REVERSED
CREATED | PENDING_BANK -> EXPIRED            (expiry outcome)
```

- `REVERSED` is added to the status union; the reversal *flow* is out of scope,
  but the state and transition exist.
- `UNKNOWN` is never treated as `DECLINED`.
- `APPROVED` is never written without `bank_reference` + `transaction_id`.
- Illegal transitions throw `409 ConflictException`; no partial writes.

## API changes

Gateway (`/v1`) and payment-service mirror each other:

- `GET /v1/payment-intents/{paymentId}` → intent (404 if missing).
- `POST /v1/payment-intents/{paymentId}/cancel` → intent or `409` when not
  cancellable. Cancellable states: `CREATED` (always) and `PENDING_BANK` only
  when no bank result has been recorded. Races with an in-flight authorization
  resolve to `PENDING_BANK`/final state, never double-cancel.
- Existing `POST` create/confirm/session/callback keep their paths and shapes;
  create now derives `merchant_id` from `x-participant-id`.

## Persistence architecture

```
services/payment-service/
  prisma/
    schema.prisma           # hand-edited schema source
    migrations/             # generated plain-SQL migrations (reviewed)
  sqlc.yaml
  db/
    schema.sql              # generated from schema.prisma (do not hand-edit)
    query.sql
  src/
    db/                     # generated by sqlc (do not hand-edit)
    payment-intent.repository.ts
    payment-intent.service.ts
    database.provider.ts    # postgres.js client lifecycle
```

- `schema.prisma` is the only hand-edited schema source; migrations are
  generated from it by Prisma Migrate.
- `db/schema.sql` is regenerated from `schema.prisma` before `sqlc generate`
  (`prisma migrate diff --from-empty --to-schema-datamodel`), so sqlc types
  match the migrated schema.
- A `Database` provider owns the `postgres.js` client from `DATABASE_URL`
  (`postgres://payment:<password>@<cluster>/payment`).
- Repositories take the client/transaction and call generated functions;
  `PaymentIntentService` keeps its public methods and delegates.
- Startup fails fast if `DATABASE_URL` is missing; health check pings the DB.
- `docker-compose.yml` adds one PostgreSQL 16 cluster plus an init script that
  creates the `payment` database, its `payment` role, and `payment_test`; the
  cluster is shared with later services but each gets its own database/role.
- Production PITR (WAL archiving, base backups, retention, restore drill) is
  configured under `infra/` per ADR-0003; the dev stack does not run PITR.

## Migration workflow

- `npm run db:migrate` → `prisma migrate dev` (local, generates a migration).
- `npm run db:deploy` → `prisma migrate deploy` (CI / environments).
- `npm run db:reset` → `prisma migrate reset` (drop, re-apply, re-seed).
- `npm run db:codegen` → regenerate `db/schema.sql` then `sqlc generate`.
- Migrations are plain SQL and reviewed; expand/contract only (add, backfill,
  switch, then drop in a later deploy).
- Prisma Migrate is forward-only; local rollback is `db:reset`, production is
  PITR restore or a forward fix.
- A `test` database (`payment_test`) is migrated with `prisma migrate deploy`
  before the integration/e2e suites.

## Testing seams (behavior, not internals)

1. **Repository integration** against real Postgres: insert/read/transition,
   unique idempotency, state history rows.
2. **Service behavior** with the repository seam: illegal transitions rejected,
   idempotent repeat, `409` on payload mismatch, cancel rules.
3. **HTTP/e2e**: create → session → approve → callback → confirm; `GET`;
   `cancel`; restart the service process and re-read the payment.
4. **Gateway**: `GET`/`cancel` forwarded, participant header required, 404/409
   mapping preserved.

## Acceptance evidence

- [ ] `docker compose up` starts the shared PostgreSQL cluster; the init script
      creates the `payment` database/role and `payment_test`; `prisma migrate
      deploy` applies cleanly from empty.
- [ ] `payment-service` connects only to the `payment` database; no other
      service's database or role is reachable.
- [ ] `infra/` contains the PITR configuration template and a restore runbook
      (RPO ≤ 5 min, RTO ≤ 1 h), with the first restore drill recorded.
- [ ] Creating and confirming a payment, then restarting `payment-service`,
      still returns the same intent and status.
- [ ] Repeating create with the same key returns the original payment; a
      different payload returns `409`; two merchants can use the same key.
- [ ] Illegal transitions return `409` and write no state/history rows.
- [ ] `GET /v1/payment-intents/{id}` returns the intent; unknown → `404`.
- [ ] `cancel` works for `CREATED` and is rejected for non-cancellable states.
- [ ] `payment_state_history` has one row per transition with actor/reason.
- [ ] `npm test`, `npm run lint`, and affected service builds pass.
- [ ] `git diff --check` is clean.

## Dependencies / unblocks

- **Depends on:** ADR-0002 and ADR-0003 (accepted). No other feature blockers.
- **Unblocks:** outbox publisher + inbox (Step 5), signed webhooks (Step 7),
  reconciliation (Step 8), audit intake (Step 9).

## Out of scope

- Prisma Client / ORM at runtime (Prisma Migrate only).
- Outbox publisher/worker, inbox, event bus, async confirm (`202`).
- Reversal execution, webhooks, reconciliation, audit service.
- Real MiniBank adapter and adapter-contract changes.
- mTLS, KMS/HSM, encryption at rest.
- Persistence for services other than `payment-service`.

## Open questions

1. **Transport ADR-0001** is still unwritten; this spec assumes the current
   internal HTTP and does not change it.
2. Confirm the cancellable-state rule and whether cancel during an in-flight
   authorization should wait, fail, or record an intent to cancel.
3. Decide the retention/cleanup policy for `payment_state_history` and expired
   intents before production.

## Comments

- 2026-12-10: Drafted from the architecture review discussion. ADR-0002 (sqlc +
  Prisma Migrate) and ADR-0003 (shared cluster, one DB per service, PITR)
  accepted; tickets not yet split.
