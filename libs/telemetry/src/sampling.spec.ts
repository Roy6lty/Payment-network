import { shouldSampleSuccess } from './sampling.js';

describe('shouldSampleSuccess', () => {
  it('always keeps when rate is 1 and drops when rate is 0', () => {
    expect(shouldSampleSuccess('request-1', 1)).toBe(true);
    expect(shouldSampleSuccess('request-1', 0)).toBe(false);
  });

  it('is deterministic for the same identifier', () => {
    const first = shouldSampleSuccess('trace-abc', 0.5);
    const second = shouldSampleSuccess('trace-abc', 0.5);

    expect(first).toBe(second);
  });

  it('samples roughly the configured share', () => {
    let kept = 0;

    for (let index = 0; index < 10_000; index += 1) {
      if (shouldSampleSuccess(`trace-${index}`, 0.1)) {
        kept += 1;
      }
    }

    expect(kept).toBeGreaterThan(700);
    expect(kept).toBeLessThan(1_300);
  });
});
