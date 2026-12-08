function positiveIntegerFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];

  if (raw === undefined) {
    return fallback;
  }

  const value = Number(raw);

  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export const REQUEST_LIMITS = {
  merchantOrderId: positiveIntegerFromEnv('MAX_MERCHANT_ORDER_ID_LENGTH', 64),
  idempotencyKey: positiveIntegerFromEnv('MAX_IDEMPOTENCY_KEY_LENGTH', 128),
  authorizationReference: positiveIntegerFromEnv(
    'MAX_AUTHORIZATION_REFERENCE_LENGTH',
    256,
  ),
  bankCategory: positiveIntegerFromEnv('MAX_BANK_CATEGORY_LENGTH', 64),
};
