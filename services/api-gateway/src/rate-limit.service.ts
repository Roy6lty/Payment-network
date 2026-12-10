import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { RateLimitPolicies } from './rate-limit.policy.js';
import { RateLimitStore } from './rate-limit.store.js';
import type {
  RateLimitBucket,
  RateLimitBucketResult,
  RateLimitDecision,
} from './rate-limit.types.js';

@Injectable()
export class RateLimitService {
  constructor(
    private readonly store: RateLimitStore,
    private readonly policies: RateLimitPolicies,
  ) {}

  async consumeClient(
    clientId: string,
    policyName?: string,
  ): Promise<RateLimitDecision> {
    const buckets: RateLimitBucket[] = [
      {
        key: rateLimitKey(clientId, 'global'),
        policy: this.policies.global,
      },
    ];

    if (policyName !== undefined) {
      buckets.push({
        key: rateLimitKey(clientId, `route:${policyName}`),
        policy: this.policies.getRoute(policyName),
      });
    }

    return this.consume(buckets);
  }

  async consumeFailedAttempt(identity: string): Promise<RateLimitDecision> {
    return this.consume([
      {
        key: rateLimitKey(identity, 'failed-signature'),
        policy: this.policies.failedSignature,
      },
    ]);
  }

  private async consume(
    buckets: RateLimitBucket[],
  ): Promise<RateLimitDecision> {
    let results: RateLimitBucketResult[];

    try {
      results = await this.store.consume(buckets);
    } catch {
      throw new ServiceUnavailableException(
        'Rate limit store is unavailable',
      );
    }

    return summarize(results);
  }
}

export function rateLimitKey(identity: string, scope: string): string {
  return `rate:{${encodeURIComponent(identity)}}:${scope}`;
}

function summarize(results: RateLimitBucketResult[]): RateLimitDecision {
  if (results.length === 0) {
    return {
      allowed: true,
      limit: 0,
      remaining: 0,
      resetMs: 0,
      retryAfterMs: 0,
      buckets: [],
    };
  }

  const denied = results.filter((result) => !result.allowed);

  if (denied.length > 0) {
    const mostRestrictive = denied.reduce((current, candidate) =>
      candidate.retryAfterMs > current.retryAfterMs ? candidate : current,
    );

    return {
      allowed: false,
      limit: mostRestrictive.limit,
      remaining: mostRestrictive.remaining,
      resetMs: mostRestrictive.resetMs,
      retryAfterMs: mostRestrictive.retryAfterMs,
      buckets: results,
    };
  }

  const mostRestrictive = results.reduce((current, candidate) =>
    candidate.remaining < current.remaining ? candidate : current,
  );

  return {
    allowed: true,
    limit: mostRestrictive.limit,
    remaining: mostRestrictive.remaining,
    resetMs: mostRestrictive.resetMs,
    retryAfterMs: 0,
    buckets: results,
  };
}
