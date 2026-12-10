# ADR-0003 — Database topology and recovery

- **Status:** Accepted
- **Date:** 2026-12-10
- **Deciders:** Payment Network
- **Related:** [ADR-0002 — Persistence and SQL tooling](0002-persistence-and-sql-tooling.md)

## Context

ADR-0002 chooses PostgreSQL, sqlc, and Prisma Migrate for `payment-service`.
This ADR fixes how PostgreSQL is deployed and how it recovers: one cluster or
many, one database per service or shared, and what backs the forward-only
migration model.

Constraints:

- Payment state must survive process and node failure.
- Services must not read each other's tables.
- The MVP should not carry the operational cost of one cluster per service.
- Prisma Migrate has no down migrations, so recovery must not depend on them.

## Decision

### Topology

- Run **one PostgreSQL 16 cluster** shared by all data-owning services.
- Each service gets **one logical database from that cluster**:
  `payment`, `identity`, `notification`, `reconciliation`, `audit`,
  `bank_integration` as they come online.
- Each service has its **own login role**, scoped to its database only. No role
  has access to another service's database, and services never write across
  databases.
- Each service has its own `DATABASE_URL` and runs its own migrations against
  its own database. The cluster is shared infrastructure; the data is not.
- Local development uses the same shape: one Postgres service in
  `docker-compose.yml`, with an init script that creates the service databases
  and roles. Tests use `<service>_test` databases.
- Put a connection pooler (PgBouncer) in front of the cluster before scaling
  replicas, and give each service its own pool limits.

### Stage scope and benchmarking

- The shared cluster is a **development/MVP** choice. It keeps the local and
  early environments simple.
- **Benchmarking caveat:** databases in one cluster share memory, CPU,
  connections, and I/O, so a benchmark run against the shared cluster measures
  the cluster, not the service under test. Per-service latency/throughput
  numbers taken there are not trustworthy.
- Run benchmarks against a **dedicated cluster/instance** for the service under
  test, or isolate it on its own cluster. Do not publish or tune from shared-
  cluster results.
- Revisit the topology before production load testing and at each split trigger
  (see Resource governance, below).

### Resource governance and split criteria

- Size the cluster for the **sum** of expected load plus headroom. A container or
  instance memory limit applies to the whole cluster, not per database.
- Keep one connection budget: global `max_connections`, PgBouncer in front, and
  a small per-service pool.
- Per-role guards: `ALTER ROLE <service> SET statement_timeout`,
  `idle_in_transaction_session_timeout`, and a bounded `work_mem` so one
  service cannot starve the others.
- Monitor per database (`pg_stat_statements`, `pg_stat_database`); alert on the
  top consumer.
- **Split trigger:** move a service to its own cluster when it shows sustained
  p95 latency, connection saturation, or data volume beyond the agreed budget,
  or when compliance requires physical isolation. `payment` is the first
  candidate.

### Recovery (PITR)

Production must have **point-in-time recovery**, not just nightly dumps:

- Continuous WAL archiving to durable, encrypted object storage (or a managed
  Postgres offering with PITR) plus daily base backups.
- Retention per policy; assume at least 30 days unless the security/compliance
  owner sets otherwise.
- Documented targets: **RPO ≤ 5 minutes**, **RTO ≤ 1 hour** for the MVP.
- A written restore runbook, and a **restore drill** at least quarterly.
- WAL archive and backups stored separately from the primary's volume/region.

Local `docker-compose` runs without PITR; PITR is a production/staging
requirement configured in `infra/`, not in the dev stack.

### Migration discipline

Prisma Migrate is forward-only, so all schema changes follow **expand/contract**:

1. **Expand**: add new nullable columns/tables/indexes; deploy app that writes
   both old and new.
2. **Migrate**: backfill in batches; switch reads to the new shape.
3. **Contract**: drop the old shape only after no deployed app version uses it.

Destructive changes require a verified backup/PITR window first and are shipped
separately from application rollouts. Rolling back the *app* must always be safe
because the schema stays backward-compatible.

## Consequences

Positive:

- One cluster to operate, back up, and monitor for the MVP.
- Logical isolation: each service owns its database and role.
- Forward-only migrations are backed by PITR, not by untested down scripts.

Negative / accepted risks:

- **Blast radius:** a cluster outage affects every service. Mitigate with HA,
  resource limits, and monitoring.
- **Noisy neighbor:** one service's load can affect others. Mitigate with pool
  limits and per-database monitoring.
- **Benchmarking is harder:** shared resources make per-service performance
  numbers unreliable; benchmarks need a dedicated cluster for the service under
  test.
- Isolation is logical, not physical; a cluster-level mistake can reach all
  databases.
- Restore is cluster-wide in practice; recovering one database still needs
  care and a runbook.
- PITR adds storage cost and an operational drill.

## Alternatives considered

- **One cluster per service** — strongest isolation, rejected for MVP
  operational cost; revisit if a service's compliance or load profile demands it.
- **One shared database with one schema per service** — weaker isolation and
  easier accidental cross-service queries; rejected.
- **One shared database and schema** — rejected outright; violates data
  ownership.
- **Snapshot-only backups** — rejected: does not meet the RPO target.

## References

- `docs/microservices-architecture-plan.md` §Data ownership
- `prd-payment_netwoek.txt` §11 Data model, §12 Consistency and reliability
- PostgreSQL continuous archiving / PITR:
  https://www.postgresql.org/docs/current/continuous-archiving.html
- [ADR-0002 — Persistence and SQL tooling](0002-persistence-and-sql-tooling.md)
