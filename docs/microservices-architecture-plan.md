# Payment Network Microservices Architecture Plan

## Architecture

The payment network will be implemented as independently deployable NestJS
services. The external interface is REST over HTTPS. Synchronous internal calls
use gRPC with service authentication. Durable workflows use a Kafka-compatible
event bus such as Kafka or Redpanda.

```text
Business
   |
   | HTTPS + Ed25519 signature
   v
API Gateway
   |
   | gRPC
   v
Payment Service
   |
   | transactional outbox -> event bus
   v
Bank Adapter Gateway
   |
   | gRPC
   v
MiniBank Adapter
   |
   | HTTPS + signature/mTLS
   v
MiniBank

Payment Service -> event bus -> Notification Service -> business webhook
Payment Service -> event bus -> Reconciliation Service
All services -> event bus -> Audit Service
```

## Services

### API Gateway

Owns no business data. It exposes the business REST API, verifies participant
signatures, applies rate limits, assigns request IDs, and routes commands to
the appropriate service.

### Identity Service

Owns participants, integrations, public signing keys, key status, rotation
metadata, and request replay protection. It publishes integration changes so
other services can maintain local projections instead of reading its database.

### Payment Service

Owns payment intents, attempts, idempotency, payment state transitions, and
payment state history. It is the only service allowed to change payment state.

### Bank Adapter Gateway

Owns bank routing and the canonical bank adapter contract. It selects the
correct bank adapter and translates durable payment commands into adapter
operations.

### MiniBank Adapter

Owns MiniBank transport and operation records. It signs requests to MiniBank,
maps MiniBank responses to the canonical result contract, and records bank
references. It never updates Payment Service data directly.

### Notification Service

Owns webhook deliveries, delivery attempts, retry schedules, and dead-letter
state. It consumes payment status events and sends signed webhooks at least
once.

### Reconciliation Service

Owns unknown-payment work items and polling attempts. It queries banks through
the adapter contract and can resolve an unknown payment only from a signed bank
result.

### Audit Service

Owns append-only audit records for authentication, payment transitions,
integration actions, bank operations, webhook attempts, and reconciliation.

## Communication

External endpoints:

```text
POST /v1/payment-intents
GET  /v1/payment-intents/{paymentId}
POST /v1/payment-intents/{paymentId}/confirm
POST /v1/payment-intents/{paymentId}/cancel
```

Use gRPC with mTLS for synchronous internal communication:

- API Gateway to Payment Service
- Administrative API Gateway calls to Identity Service
- Bank Adapter Gateway to bank-specific adapters
- Reconciliation Service to Bank Adapter Gateway

Use asynchronous events for durable workflows:

| Topic | Producer | Consumers |
| --- | --- | --- |
| `integration.changed.v1` | Identity Service | API Gateway, Notification Service, Adapter Gateway |
| `payment.authorization.requested.v1` | Payment Service | Bank Adapter Gateway |
| `bank.authorization.result.v1` | Bank Adapter Gateway | Payment Service, Audit Service |
| `payment.status.changed.v1` | Payment Service | Notification, Audit, Reconciliation |
| `payment.unknown.detected.v1` | Payment Service | Reconciliation, Audit |
| `bank.status.query.requested.v1` | Reconciliation | Bank Adapter Gateway |
| `bank.status.result.v1` | Bank Adapter Gateway | Payment Service, Reconciliation |
| `payment.reversal.requested.v1` | Payment Service | Bank Adapter Gateway |
| `audit.event.v1` | All services | Audit Service |

Partition payment events by `payment_id` to preserve ordering for one payment.
Every event envelope includes an event ID, event type, schema version, producer,
timestamp, payment ID, correlation ID, causation ID, trace ID, idempotency key,
and payload.

## Data Layer

Each service owns a separate PostgreSQL database, or at minimum a separate
schema and database user on a shared PostgreSQL cluster. Services must never
read or write another service's tables.

### Identity database

- `participants`
- `integrations`
- `signing_keys`
- `request_nonces`

### Payment database

- `payment_intents`
- `payment_attempts`
- `payment_state_history`
- `idempotency_records`
- `outbox_events`
- `inbox_events`

### Adapter database

- Bank operation records
- Adapter idempotency records
- Request and response references
- Bank transaction references

### Notification database

- `webhook_deliveries`
- Delivery attempts
- Retry schedules
- Dead-letter records
- Consumed event IDs

### Reconciliation database

- Unknown-payment work items
- Polling attempts
- Reconciliation results
- Operational escalation records

### Audit database

- Append-only audit events
- Actor and participant references
- Payment and attempt references
- Correlation IDs and metadata

Private keys and bank credentials belong in a secrets manager or KMS, never in
PostgreSQL. Redis may be used for rate limits, short-lived caches, and replay
windows, but it is not a source of truth for payment state.

## Reliability Rules

Each service that publishes events uses a transactional outbox. Each service
that consumes events uses an inbox or processed-event table. The standard flow
is:

1. Receive an event.
2. Insert its event ID into the local inbox inside a transaction.
3. Ignore it if the event was already processed.
4. Apply the local state change.
5. Create outbound outbox events if required.
6. Commit the transaction.
7. Acknowledge the event.

There is no two-phase commit. Payment orchestration is a state-machine-driven
saga owned by the Payment Service.

Repeated create or confirm requests use the merchant idempotency key. Bank
operations use a stable payment and attempt identifier. Duplicate bank results
are ignored after the first valid state transition. A timeout produces
`UNKNOWN`, never `DECLINED`, and reconciliation must query the bank before a
retry.

## Payment Flow

1. The Gateway verifies the business signature and calls Payment Service.
2. Payment Service creates the payment and outbox event in one transaction.
3. Confirmation changes the payment to `PENDING_BANK` and creates an attempt.
4. The Gateway returns `202 Accepted` with the current payment state.
5. The Adapter Gateway routes the authorization event to MiniBank Adapter.
6. MiniBank performs the authorization, atomic debit, and ledger credit.
7. The adapter publishes the signed bank result.
8. Payment Service stores the result and bank reference in a local transaction.
9. Payment Service publishes a payment status event.
10. Notification Service sends the signed business webhook.

The Payment Service must never report `APPROVED` without a signed bank result
and bank transaction reference.

## Implementation Sequence

1. Define service contracts, event schemas, and database ownership.
2. Add local PostgreSQL, Kafka/Redpanda, and secrets infrastructure.
3. Implement Identity Service and key management.
4. Implement API Gateway signature verification and routing.
5. Implement Payment Service, idempotency, and the state machine.
6. Implement shared outbox/inbox infrastructure without shared domain models.
7. Implement Bank Adapter Gateway and a fake bank contract adapter.
8. Implement MiniBank Adapter.
9. Implement Notification Service and webhook retries.
10. Implement Reconciliation Service.
11. Implement Audit Service.
12. Add tracing, metrics, health checks, and resilience tests.

The MVP does not include cross-bank settlement, balances, or a network ledger.
Those remain owned by the bank or are deferred until a separate settlement
design exists.
