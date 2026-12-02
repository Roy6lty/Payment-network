import { CircuitBreakerRegistry } from './circuit-breaker.js';
import { CircuitOpenException } from './downstream-exceptions.js';

const failingOperation = async () => {
  throw new Error('downstream failed');
};

describe('CircuitBreakerRegistry', () => {
  let now: number;

  const registry = (
    options: ConstructorParameters<typeof CircuitBreakerRegistry>[0] = {},
  ) =>
    new CircuitBreakerRegistry({
      failureThreshold: 2,
      openMs: 1000,
      openMaxMs: 4000,
      jitterRatio: 0,
      now: () => now,
      random: () => 0,
      ...options,
    });

  beforeEach(() => {
    now = 0;
  });

  it('opens after consecutive failures and allows a probe after the cooldown', async () => {
    const breaker = registry();

    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow('downstream failed');
    expect(breaker.getState('payment-service')).toMatchObject({
      status: 'CLOSED',
      failures: 1,
    });

    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow('downstream failed');
    expect(breaker.getState('payment-service')).toMatchObject({
      status: 'OPEN',
      failures: 2,
    });

    expect(() => breaker.assertAvailable('payment-service')).toThrow(
      CircuitOpenException,
    );
    expect(() => breaker.assertAvailable('payment-service')).toThrow(
      expect.objectContaining({ retryAfterSeconds: 1 }),
    );

    now += 1000;

    expect(() => breaker.assertAvailable('payment-service')).not.toThrow();
    await expect(
      breaker.execute('payment-service', async () => 'recovered'),
    ).resolves.toBe('recovered');
    expect(breaker.getState('payment-service')).toMatchObject({
      status: 'CLOSED',
      failures: 0,
    });
  });

  it('allows only one half-open probe at a time', async () => {
    const breaker = registry({ failureThreshold: 1 });
    let resolveProbe: (value: string) => void = () => undefined;

    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow();

    now += 1000;

    const probe = breaker.execute(
      'payment-service',
      () =>
        new Promise<string>((resolve) => {
          resolveProbe = resolve;
        }),
    );

    await expect(
      breaker.execute('payment-service', async () => 'second probe'),
    ).rejects.toBeInstanceOf(CircuitOpenException);

    resolveProbe('recovered');
    await expect(probe).resolves.toBe('recovered');
    expect(breaker.getState('payment-service').status).toBe('CLOSED');
  });

  it('backs off exponentially when a half-open probe fails', async () => {
    const breaker = registry({
      failureThreshold: 1,
      openMs: 1000,
      openMaxMs: 2000,
    });

    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow();
    expect(breaker.getState('payment-service').nextProbeAt).toBe(1000);

    now = 1000;
    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow();
    expect(breaker.getState('payment-service')).toMatchObject({
      status: 'OPEN',
      nextProbeAt: 3000,
    });

    now = 3000;
    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow();
    expect(breaker.getState('payment-service')).toMatchObject({
      status: 'OPEN',
      nextProbeAt: 5000,
    });
    expect(() => breaker.assertAvailable('payment-service')).toThrow(
      expect.objectContaining({ retryAfterSeconds: 2 }),
    );
  });

  it('does not count expected client errors as downstream failures', async () => {
    const breaker = registry({ failureThreshold: 2 });

    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow();
    expect(breaker.getState('payment-service').failures).toBe(1);

    await expect(
      breaker.execute(
        'payment-service',
        async () => {
          throw new Error('client error');
        },
        () => false,
      ),
    ).rejects.toThrow('client error');
    expect(breaker.getState('payment-service')).toMatchObject({
      status: 'CLOSED',
      failures: 0,
    });
  });

  it('adds jitter to the probe cooldown', async () => {
    const breaker = registry({
      failureThreshold: 1,
      openMs: 1000,
      jitterRatio: 0.2,
      random: () => 0.5,
    });

    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow();
    expect(breaker.getState('payment-service').nextProbeAt).toBe(1100);
  });

  it('resets the recorded state', async () => {
    const breaker = registry({ failureThreshold: 1 });

    await expect(
      breaker.execute('payment-service', failingOperation),
    ).rejects.toThrow();
    expect(breaker.getState('payment-service').status).toBe('OPEN');

    breaker.reset('payment-service');
    expect(breaker.getState('payment-service')).toMatchObject({
      status: 'CLOSED',
      failures: 0,
    });
  });
});
