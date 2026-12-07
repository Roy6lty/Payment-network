const REDACTED = '[REDACTED]';
const MAX_DEPTH = 6;
const MAX_STRING_LENGTH = 2048;

const FORBIDDEN_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-signature',
  'signature',
  'x-nonce',
  'nonce',
  'body',
  'rawbody',
  'raw_body',
  'password',
  'passwd',
  'token',
  'access_token',
  'refresh_token',
  'secret',
  'client_secret',
  'privatekey',
  'private_key',
  'apikey',
  'api_key',
  'otp',
  'otp_code',
  'cvv',
  'pin',
]);

function isForbidden(key: string): boolean {
  return FORBIDDEN_KEYS.has(key.toLowerCase());
}

function redactString(value: string): string {
  return value.length > MAX_STRING_LENGTH
    ? `${value.slice(0, MAX_STRING_LENGTH)}…[truncated]`
    : value;
}

function redactValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) {
    return '[TRUNCATED]';
  }

  if (typeof value === 'string') {
    return redactString(value);
  }

  if (value instanceof Error) {
    return {
      type: value.name,
      message: redactString(value.message),
      ...(value.stack ? { stack: redactString(value.stack) } : {}),
    };
  }

  if (Array.isArray(value)) {
    return value.map((entry) => redactValue(entry, depth + 1));
  }

  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};

    for (const [key, entry] of Object.entries(value)) {
      output[key] = isForbidden(key)
        ? REDACTED
        : redactValue(entry, depth + 1);
    }

    return output;
  }

  return value;
}

export function redact(
  attributes: Record<string, unknown>,
): Record<string, unknown> {
  return redactValue(attributes, 0) as Record<string, unknown>;
}

export { REDACTED };
