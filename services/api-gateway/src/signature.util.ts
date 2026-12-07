const DEFAULT_MAX_SKEW_MS = 300_000;

export const MAX_NONCE_LENGTH = 128;

export function signatureMaxSkewMs(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const parsed = Number(env.SIGNATURE_MAX_SKEW_MS ?? DEFAULT_MAX_SKEW_MS);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_SKEW_MS;
}

export function nonceTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  return Math.max(signatureMaxSkewMs(env) * 2, 60_000);
}
