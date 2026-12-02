import { Injectable } from '@nestjs/common';
import { CircuitOpenException } from './downstream-exceptions.js';

type CircuitStatus = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface CircuitRecord {
  status: CircuitStatus;
  failures: number;
  openDurationMs: number;
  nextProbeAt: number;
  halfOpenInFlight: boolean;
}

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  openMs?: number;
  openMaxMs?: number;
  jitterRatio?: number;
  now?: () => number;
  random?: () => number;
}

const DEFAULT_FAILURE_THRESHOLD = 5;
const DEFAULT_OPEN_MS = 10_000;
const DEFAULT_OPEN_MAX_MS = 60_000;
const DEFAULT_JITTER_RATIO = 0.2;

/**
 * Tracks one circuit per downstream service.
 *
 * CLOSED lets requests through. After consecutive failures it opens and
 * rejects requests until the cooldown ends. It then becomes HALF_OPEN,
 * allowing one probe request to decide whether to close or reopen.
 */
@Injectable()
export class CircuitBreakerRegistry {
  private readonly records = new Map<string, CircuitRecord>();
  private readonly failureThreshold: number;
  private readonly openMs: number;
  private readonly openMaxMs: number;
  private readonly jitterRatio: number;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = positiveInteger(
      options.failureThreshold ??
        numberFromEnv(
          'CIRCUIT_FAILURE_THRESHOLD',
          DEFAULT_FAILURE_THRESHOLD,
        ),
      DEFAULT_FAILURE_THRESHOLD,
    );
    this.openMs = positiveNumber(
      options.openMs ?? numberFromEnv('CIRCUIT_OPEN_MS', DEFAULT_OPEN_MS),
      DEFAULT_OPEN_MS,
    );
    this.openMaxMs = positiveNumber(
      options.openMaxMs ??
        numberFromEnv('CIRCUIT_OPEN_MAX_MS', DEFAULT_OPEN_MAX_MS),
      DEFAULT_OPEN_MAX_MS,
    );
    this.jitterRatio = clamp(
      options.jitterRatio ??
        numberFromEnv('CIRCUIT_JITTER_RATIO', DEFAULT_JITTER_RATIO),
      0,
      1,
    );
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
  }

  /**
   * Throws when the circuit should reject a request without calling the
   * downstream: while open, or while a half-open probe is already in flight.
   */
  assertAvailable(service: string): void {
    const record = this.recordFor(service);

    if (record.status === 'CLOSED') {
      return;
    }

    if (record.status === 'HALF_OPEN' && !record.halfOpenInFlight) {
      return;
    }

    if (record.status === 'OPEN' && this.now() >= record.nextProbeAt) {
      return;
    }

    throw new CircuitOpenException(this.retryAfterSeconds(record));
  }

  /**
   * Runs an operation under the breaker, records its outcome, and rethrows any
   * error. `isFailure` decides which errors count against the circuit.
   */
  async execute<T>(
    service: string,
    operation: () => Promise<T>,
    isFailure: (error: unknown) => boolean = () => true,
  ): Promise<T> {
    this.acquire(service);

    try {
      const result = await operation();
      this.recordSuccess(service);
      return result;
    } catch (error) {
      if (isFailure(error)) {
        this.recordFailure(service);
      } else {
        this.recordSuccess(service);
      }

      throw error;
    }
  }

  /**
   * Returns a read-only snapshot for tests and diagnostics.
   */
  getState(service: string): {
    status: CircuitStatus;
    failures: number;
    nextProbeAt: number;
  } {
    const record = this.recordFor(service);

    return {
      status: record.status,
      failures: record.failures,
      nextProbeAt: record.nextProbeAt,
    };
  }

  /**
   * Clears one service's circuit, or every circuit when no service is given.
   */
  reset(service?: string): void {
    if (service === undefined) {
      this.records.clear();
    } else {
      this.records.delete(service);
    }
  }

  /**
   * Admits a request if the circuit allows it. Moves an expired OPEN circuit
   * to HALF_OPEN and reserves its single probe.
   */
  private acquire(service: string): void {
    const record = this.recordFor(service);
    const now = this.now();

    if (record.status === 'OPEN') {
      if (now < record.nextProbeAt) {
        throw new CircuitOpenException(this.retryAfterSeconds(record));
      }

      record.status = 'HALF_OPEN';
      record.halfOpenInFlight = false;
    }

    if (record.status === 'HALF_OPEN') {
      if (record.halfOpenInFlight) {
        throw new CircuitOpenException(this.retryAfterSeconds(record));
      }

      record.halfOpenInFlight = true;
    }
  }

  /**
   * Closes the circuit and clears the failure count after a successful call.
   */
  private recordSuccess(service: string): void {
    const record = this.recordFor(service);

    record.status = 'CLOSED';
    record.failures = 0;
    record.openDurationMs = this.openMs;
    record.nextProbeAt = 0;
    record.halfOpenInFlight = false;
  }

  /**
   * Counts a failure while CLOSED, opening at the threshold. A failed
   * HALF_OPEN probe reopens immediately with a longer cooldown.
   */
  private recordFailure(service: string): void {
    const record = this.recordFor(service);

    if (record.status === 'HALF_OPEN') {
      this.open(record, record.openDurationMs * 2);
      return;
    }

    if (record.status === 'CLOSED') {
      record.failures += 1;

      if (record.failures >= this.failureThreshold) {
        this.open(record, this.openMs);
      }
    }
  }

  /**
   * Opens the circuit, caps the cooldown, and schedules the next probe with
   * jitter so replicas do not retry at the same instant.
   */
  private open(record: CircuitRecord, durationMs: number): void {
    record.status = 'OPEN';
    record.failures = this.failureThreshold;
    record.openDurationMs = Math.min(durationMs, this.openMaxMs);
    record.halfOpenInFlight = false;
    record.nextProbeAt =
      this.now() +
      record.openDurationMs +
      this.random() * this.jitterRatio * record.openDurationMs;
  }

  /**
   * Converts the remaining cooldown to whole seconds for the Retry-After
   * header, never less than one.
   */
  private retryAfterSeconds(record: CircuitRecord): number {
    const remainingMs =
      record.status === 'OPEN'
        ? Math.max(0, record.nextProbeAt - this.now())
        : Math.max(0, this.openMs);

    return Math.max(1, Math.ceil(remainingMs / 1000));
  }

  /**
   * Returns the mutable state for a service, creating a closed circuit on
   * first use.
   */
  private recordFor(service: string): CircuitRecord {
    let record = this.records.get(service);

    if (!record) {
      record = {
        status: 'CLOSED',
        failures: 0,
        openDurationMs: this.openMs,
        nextProbeAt: 0,
        halfOpenInFlight: false,
      };
      this.records.set(service, record);
    }

    return record;
  }
}

/**
 * Reads a numeric environment variable, falling back when it is missing or
 * not finite.
 */
function numberFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);

  return Number.isFinite(value) ? value : fallback;
}

/**
 * Returns `value` when it is a finite positive number, otherwise `fallback`.
 */
function positiveNumber(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Returns a floored integer of at least one, otherwise `fallback`.
 */
function positiveInteger(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

/**
 * Constrains `value` to the inclusive `[min, max]` range.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
