# Signing-key revocation events (v1)

Identity-service publishes this event after a signing key is marked `REVOKED`.
Api-gateway subscribes and deletes the matching key from its local cache.

## Channel

The channel is fixed:

```text
identity.signing-key.revoked
```

Both services connect through `REDIS_URL`, so publisher and subscribers use the
same Redis instance.

## Payload

```json
{
  "version": 1,
  "event": "signing-key.revoked",
  "clientId": "biz_demo",
  "keyId": "key_demo",
  "revokedAt": "2026-12-08T13:30:44.000Z"
}
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `version` | number | yes | Contract version. Must be `1`. |
| `event` | string | yes | Must be `signing-key.revoked`. |
| `clientId` | string | yes | Participant that owns the key. |
| `keyId` | string | yes | Revoked key ID. |
| `revokedAt` | string | yes | ISO-8601 timestamp of the revocation. |

## Delivery semantics

Redis pub/sub is best effort. Messages can be lost while a gateway is offline,
reconnecting, or otherwise disconnected.

- The signing-key cache TTL remains the correctness guarantee. A missed event
  still expires within `SIGNING_KEY_CACHE_TTL_MS`.
- A gateway clears its entire signing-key cache whenever its Redis subscription
  connects or reconnects, including the first successful connection.
- Invalid, unknown-version, or malformed events are ignored.
- Invalidation is idempotent: deleting an absent cache entry is a no-op.
- Identity-service does not fail the revoke request if publishing fails. A
  failed publish is logged and the TTL fallback still applies.
