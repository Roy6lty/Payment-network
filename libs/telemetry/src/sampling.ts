export function sampleRateFromEnv(): number {
  const parsed = Number(process.env.LOG_SAMPLE_RATE);

  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
    return parsed;
  }

  return process.env.NODE_ENV === 'production' ? 0.1 : 1;
}

export function shouldSampleSuccess(
  identifier: string | undefined,
  rate: number,
): boolean {
  if (rate >= 1) {
    return true;
  }

  if (rate <= 0 || !identifier) {
    return false;
  }

  let hash = 2166136261;

  for (let index = 0; index < identifier.length; index += 1) {
    hash ^= identifier.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  const normalized = (hash >>> 0) / 0xffffffff;

  return normalized < rate;
}
