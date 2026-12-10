export const SIGNING_KEY_REVOCATION_CHANNEL =
  'identity.signing-key.revoked';
export const SIGNING_KEY_REVOCATION_EVENT = 'signing-key.revoked';
export const SIGNING_KEY_REVOCATION_VERSION = 1;

export interface SigningKeyRef {
  clientId: string;
  keyId: string;
}

export interface SigningKeyRevokedEvent extends SigningKeyRef {
  version: typeof SIGNING_KEY_REVOCATION_VERSION;
  event: typeof SIGNING_KEY_REVOCATION_EVENT;
  revokedAt: string;
}

export function signingKeyCacheKey(clientId: string, keyId: string): string {
  return JSON.stringify([clientId, keyId]);
}

export function signingKeyEventRedisUrl(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const url = env.REDIS_URL?.trim();

  return url ? url : undefined;
}

export function buildSigningKeyRevokedEvent(
  record: SigningKeyRef,
  now = new Date(),
): SigningKeyRevokedEvent {
  return {
    version: SIGNING_KEY_REVOCATION_VERSION,
    event: SIGNING_KEY_REVOCATION_EVENT,
    clientId: record.clientId,
    keyId: record.keyId,
    revokedAt: now.toISOString(),
  };
}

export function parseSigningKeyRevokedEvent(
  raw: string,
): SigningKeyRevokedEvent | undefined {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }

  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const event = value as Record<string, unknown>;

  if (
    event.version !== SIGNING_KEY_REVOCATION_VERSION ||
    event.event !== SIGNING_KEY_REVOCATION_EVENT ||
    typeof event.clientId !== 'string' ||
    event.clientId.length === 0 ||
    typeof event.keyId !== 'string' ||
    event.keyId.length === 0 ||
    typeof event.revokedAt !== 'string' ||
    Number.isNaN(Date.parse(event.revokedAt))
  ) {
    return undefined;
  }

  return {
    version: SIGNING_KEY_REVOCATION_VERSION,
    event: SIGNING_KEY_REVOCATION_EVENT,
    clientId: event.clientId,
    keyId: event.keyId,
    revokedAt: event.revokedAt,
  };
}
