import {
  loadRateLimitConfig,
  RateLimitPolicies,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
} from './rate-limit.policy.js';

describe('rate limit policies', () => {
  it('loads the default policies', () => {
    const config = loadRateLimitConfig({});

    expect(config.global).toMatchObject({
      name: 'global',
      limit: 600,
      windowMs: DEFAULT_RATE_LIMIT_WINDOW_MS,
      burst: 600,
      cost: 1,
    });
    expect(config.failedSignature).toMatchObject({
      name: 'failed-signature',
      limit: 20,
    });
    expect(config.routes.get('payment-intent-create')).toMatchObject({
      limit: 120,
      windowMs: DEFAULT_RATE_LIMIT_WINDOW_MS,
    });
    expect(config.routes.get('payment-intent-confirm')).toMatchObject({
      limit: 300,
    });
    expect(config.routes.get('authorization-session')).toMatchObject({
      limit: 120,
    });
  });

  it('supports per-route limits and windows', () => {
    const config = loadRateLimitConfig({
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_GLOBAL_LIMIT: '900',
      RATE_LIMIT_CREATE_LIMIT: '30',
      RATE_LIMIT_CREATE_WINDOW_MS: '10000',
      RATE_LIMIT_BURST_RATIO: '0.5',
    });

    expect(config.global).toMatchObject({
      limit: 900,
      windowMs: 60000,
      burst: 450,
    });
    expect(config.routes.get('payment-intent-create')).toMatchObject({
      limit: 30,
      windowMs: 10000,
      burst: 15,
    });
  });

  it('rejects invalid limits instead of silently disabling protection', () => {
    expect(() =>
      loadRateLimitConfig({ RATE_LIMIT_GLOBAL_LIMIT: '0' }),
    ).toThrow('RATE_LIMIT_GLOBAL_LIMIT must be a positive integer');
    expect(() =>
      loadRateLimitConfig({ RATE_LIMIT_BURST_RATIO: '-1' }),
    ).toThrow('RATE_LIMIT_BURST_RATIO must be a positive number');
  });

  it('throws for an unregistered route policy', () => {
    expect(() => new RateLimitPolicies().getRoute('missing-policy')).toThrow(
      'Unknown rate limit policy "missing-policy"',
    );
  });
});
