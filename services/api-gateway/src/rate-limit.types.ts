export interface RateLimitPolicy {
  name: string;
  limit: number;
  windowMs: number;
  burst: number;
  cost: number;
}

export interface RateLimitBucket {
  key: string;
  policy: RateLimitPolicy;
}

export interface RateLimitBucketResult {
  key: string;
  allowed: boolean;
  limit: number;
  remaining: number;
  resetMs: number;
  retryAfterMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetMs: number;
  retryAfterMs: number;
  buckets: RateLimitBucketResult[];
}
