import { Injectable, SetMetadata } from '@nestjs/common';
import type { RateLimitPolicy } from './rate-limit.types.js';

export const RATE_LIMIT_POLICY_KEY = 'rateLimitPolicy';
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;

export const RateLimit = (policyName: string) =>
  SetMetadata(RATE_LIMIT_POLICY_KEY, policyName);

interface PolicyDefinition {
  limitEnv: string;
  defaultLimit: number;
  windowEnv?: string;
}

const ROUTE_POLICY_DEFINITIONS: Record<string, PolicyDefinition> = {
  'payment-intent-create': {
    limitEnv: 'RATE_LIMIT_CREATE_LIMIT',
    defaultLimit: 120,
    windowEnv: 'RATE_LIMIT_CREATE_WINDOW_MS',
  },
  'payment-intent-confirm': {
    limitEnv: 'RATE_LIMIT_CONFIRM_LIMIT',
    defaultLimit: 300,
    windowEnv: 'RATE_LIMIT_CONFIRM_WINDOW_MS',
  },
  'authorization-session': {
    limitEnv: 'RATE_LIMIT_AUTHORIZATION_LIMIT',
    defaultLimit: 120,
    windowEnv: 'RATE_LIMIT_AUTHORIZATION_WINDOW_MS',
  },
};

export interface RateLimitConfig {
  global: RateLimitPolicy;
  failedSignature: RateLimitPolicy;
  routes: ReadonlyMap<string, RateLimitPolicy>;
}

@Injectable()
export class RateLimitPolicies {
  private readonly config = loadRateLimitConfig();

  get global(): RateLimitPolicy {
    return this.config.global;
  }

  get failedSignature(): RateLimitPolicy {
    return this.config.failedSignature;
  }

  getRoute(name: string): RateLimitPolicy {
    const policy = this.config.routes.get(name);

    if (!policy) {
      throw new Error(`Unknown rate limit policy "${name}"`);
    }

    return policy;
  }
}

export function loadRateLimitConfig(
  env: NodeJS.ProcessEnv = process.env,
): RateLimitConfig {
  const defaultWindowMs = positiveInteger(
    env.RATE_LIMIT_WINDOW_MS,
    DEFAULT_RATE_LIMIT_WINDOW_MS,
    'RATE_LIMIT_WINDOW_MS',
  );
  const burstRatio = positiveNumber(
    env.RATE_LIMIT_BURST_RATIO,
    1,
    'RATE_LIMIT_BURST_RATIO',
  );

  const createPolicy = (
    name: string,
    definition: PolicyDefinition,
  ): RateLimitPolicy => {
    const limit = positiveInteger(
      env[definition.limitEnv],
      definition.defaultLimit,
      definition.limitEnv,
    );
    const windowMs =
      definition.windowEnv === undefined
        ? defaultWindowMs
        : positiveInteger(
            env[definition.windowEnv],
            defaultWindowMs,
            definition.windowEnv,
          );

    return {
      name,
      limit,
      windowMs,
      burst: Math.max(1, Math.floor(limit * burstRatio)),
      cost: 1,
    };
  };

  const routes = new Map<string, RateLimitPolicy>();

  for (const [name, definition] of Object.entries(ROUTE_POLICY_DEFINITIONS)) {
    routes.set(name, createPolicy(name, definition));
  }

  return {
    global: createPolicy('global', {
      limitEnv: 'RATE_LIMIT_GLOBAL_LIMIT',
      defaultLimit: 600,
      windowEnv: 'RATE_LIMIT_GLOBAL_WINDOW_MS',
    }),
    failedSignature: createPolicy('failed-signature', {
      limitEnv: 'RATE_LIMIT_FAILED_SIGNATURE_LIMIT',
      defaultLimit: 20,
      windowEnv: 'RATE_LIMIT_FAILED_SIGNATURE_WINDOW_MS',
    }),
    routes,
  };
}

function positiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return parsed;
}

function positiveNumber(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`);
  }

  return parsed;
}
