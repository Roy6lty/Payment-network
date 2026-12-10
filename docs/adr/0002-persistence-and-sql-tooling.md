# ADR-0002 — Persistence and SQL tooling

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Payment Network
- **Supersedes:** the "Prisma per service" recommendation in `docs/completion-roadmap.md` §3.2 — we adopt **Prisma Migrate only**, not Prisma Client/ORM

## Context

The services hold all state in in-memory `Map`s; nothing survives a restart
(`docs/steps-and-missing.md`). We need PostgreSQL ownership for the
data-owning services, starting with `payment-service`.

The completion roadmap recommended Prisma. The team does not want an ORM and
already uses **sqlc** in Go: write SQL, generate type-safe access code, no
entity/identity-map/runtime-query-builder layer.

Requirements:

- Hand-written SQL remains the source of truth.
- Compile-time types for query inputs and results.
- No ORM, no schema-first model abstraction, no hidden lazy loading.
- Plain-SQL migrations that can be reviewed; forward-only is acceptable (reset
  or restore for local rollback).
- Works with the existing NestJS + ESM + Node runtime in this repo.

## Decision

Use **sqlc** with its official **`sqlc-gen-typescript`** plugin and the
**`postgres`** (postgres.js) driver for all queries, and **Prisma Migrate** as
the migration engine. There is no Prisma Client at runtime and no ORM.

- **Migrations:** `prisma/schema.prisma` is the single hand-edited source of
  the schema. `prisma migrate dev` / `prisma migrate deploy` generate and apply
  plain-SQL migrations under `prisma/migrations/`. Migration files are ordinary
  SQL and are reviewed like any other code.
- **Queries:** `sqlc` parses `db/schema.sql` and `db/query.sql`, and the Wasm
  plugin emits typed TypeScript functions under each service's `src/db/`
  directory.
- **Schema bridge:** `db/schema.sql` is generated from `schema.prisma` with
  `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma
  --script`, so sqlc type-checks against exactly what migrations applied. It is
  a build artifact, not hand-edited.
- **Runtime:** generated sqlc functions accept the configured `postgres.js`
  client (or a transaction handle) as their first argument, so repository
  classes stay thin and transactions stay explicit.
- Layout lives next to the owning service:
  `services/payment-service/{prisma,db,sqlc.yaml}`. Only `payment-service` is
  wired in this feature; other data-owning services adopt the same layout when
  their persistence work lands.

## Consequences

Positive:

- Migrations are convenient and reviewed as plain SQL, with Prisma's
  migrate/reset/deploy workflow.
- Queries stay SQL-first and type-safe without an ORM runtime.
- Transactions, `FOR UPDATE SKIP LOCKED`, and outbox writes are written as SQL,
  which matches the reliability design.

Negative / accepted risks:

- Two tools: Prisma Migrate for schema changes, sqlc for query codegen.
- `schema.prisma` and sqlc's generated `db/schema.sql` must stay in sync;
  regenerating the schema file is part of the codegen script and CI check.
- Prisma Migrate is forward-only: there is no per-migration down/rollback. Local
  recovery is `migrate reset`; production recovery is restore or a forward fix.
- The Prisma CLI is a dev dependency and expects `DATABASE_URL` and a shadow
  database for `migrate dev`.
- `sqlc-gen-typescript` is **beta** (currently `0.1.3`). Pin the Wasm URL and
  SHA-256 in `sqlc.yaml`, and regenerate in CI to catch plugin drift.
- Generated functions do not validate runtime values; boundary validation stays
  in DTOs / repository code.
- More hand-written SQL to review than an ORM would require.

## Alternatives considered

- **Full Prisma** (Client + Migrate) — rejected: ORM runtime and model layer.
- **dbmate** — viable plain-SQL migration runner; Prisma Migrate chosen to keep
  schema changes in one declarative source.
- **Atlas** — viable migration engine with stronger drift detection; Prisma
  Migrate chosen for familiarity and bundled workflow.
- **Drizzle** — rejected: still an ORM-style schema/query layer.
- **Kysely** — viable typed query builder, but SQL is built from TS rather
  than kept as `.sql`.
- **`pgtyped`** — closest fallback if the sqlc TS plugin proves unstable;
  keeps external `.sql` and generates types.

## References

- `docs/completion-roadmap.md` Step 4 (payment persistence + state machine)
- `docs/microservices-architecture-plan.md` §Data ownership / Reliability rules
- `prd-payment_netwoek.txt` §11 Data model, §12 Consistency and reliability
- Prisma Migrate: https://www.prisma.io/docs/orm/prisma-migrate
- sqlc TypeScript plugin: https://github.com/sqlc-dev/sqlc-gen-typescript
