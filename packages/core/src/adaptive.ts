/**
 * Adaptive polling + failure backoff (competitive study: Usage4Claude's
 * SmartRefreshPolicy and UsageFetchBackoffPolicy, ported to pure TS).
 *
 * Two independent pieces:
 *
 *  1. SmartPollPolicy — a 4-level monitoring-mode state machine. When usage
 *     changes we snap back to ACTIVE (poll at the base interval); when every
 *     observed utilization is unchanged for consecutive rounds we demote:
 *     ACTIVE → IDLE_SHORT → IDLE_MEDIUM → IDLE_LONG (interval grows each
 *     level). Any change (per account, per window kind) returns to ACTIVE.
 *
 *  2. BackoffPolicy — after a failed fetch (429 / 5xx / network), automatic
 *     polls back off exponentially: 1 → 2 → 4 → … → 30 min (capped at 5 min
 *     for network errors so a laptop offline for an hour recovers quickly).
 *     A server `Retry-After` header (delta-seconds or IMF-fixdate) is honored
 *     up to 1 hour. One success fully resets. Jitter (0–20%, only ever
 *     delaying) avoids synchronized retries from many clients.
 */

// ---------------------------------------------------------------------------
// Smart poll policy
// ---------------------------------------------------------------------------

export type PollMode = "active" | "idleShort" | "idleMedium" | "idleLong";

/** Interval multipliers per mode (applied to the base poll interval). */
export const MODE_MULTIPLIER: Record<PollMode, number> = {
  active: 1,
  idleShort: 3,
  idleMedium: 6,
  idleLong: 10,
};

/** Consecutive unchanged rounds before demoting from each mode. */
const DEMOTE_AFTER: Record<PollMode, number> = {
  active: 3,
  idleShort: 6,
  idleMedium: 12,
  idleLong: Infinity, // stays here until usage changes
};

/**
 * Pure state machine. Feed it the utilization values observed in a successful
 * poll (`update`); it returns the poll interval to use until the next poll.
 */
export class SmartPollPolicy {
  currentMode: PollMode = "active";
  private unchangedCount = 0;
  private lastUtilization = new Map<string, number>();

  /**
   * Record one successful poll's utilizations (0..1, keyed per signal, e.g.
   * "5h" / "weekly" / model buckets — any key works).
   * Returns true when the mode changed.
   */
  update(utilizations: Record<string, number | null>): boolean {
    const entries = Object.entries(utilizations).filter(([, v]) => typeof v === "number");
    if (entries.length === 0) return false;
    const changed = entries.some(([k, v]) => {
      const last = this.lastUtilization.get(k);
      return last !== undefined && Math.abs((v as number) - last) > 0.01;
    });
    let modeChanged = false;
    if (changed) {
      if (this.currentMode !== "active") {
        this.currentMode = "active";
        modeChanged = true;
      }
      this.unchangedCount = 0;
    } else {
      this.unchangedCount += 1;
      const next = this.nextMode();
      if (next !== null) {
        this.currentMode = next;
        this.unchangedCount = 0;
        modeChanged = true;
      }
    }
    for (const [k, v] of entries) this.lastUtilization.set(k, v as number);
    return modeChanged;
  }

  private nextMode(): PollMode | null {
    const order: PollMode[] = ["active", "idleShort", "idleMedium", "idleLong"];
    const idx = order.indexOf(this.currentMode);
    if (this.unchangedCount >= DEMOTE_AFTER[this.currentMode] && idx < order.length - 1) {
      return order[idx + 1];
    }
    return null;
  }

  /** Current poll interval in ms given the base (ACTIVE) interval. */
  intervalMs(baseMs: number): number {
    return Math.max(baseMs, baseMs * MODE_MULTIPLIER[this.currentMode]);
  }

  reset(): void {
    this.currentMode = "active";
    this.unchangedCount = 0;
    this.lastUtilization.clear();
  }
}

// ---------------------------------------------------------------------------
// Failure backoff
// ---------------------------------------------------------------------------

export type BackoffFailure =
  | { kind: "rateLimited"; retryAfterSeconds?: number | null }
  | { kind: "serverError" }
  | { kind: "network" };

export interface BackoffState {
  consecutiveFailures: number;
  /** Epoch ms before which no automatic poll may fire; null = unrestricted. */
  retryNotBeforeMs: number | null;
}

export const BACKOFF_INITIAL: BackoffState = { consecutiveFailures: 0, retryNotBeforeMs: null };

const BASE_DELAY_S = 60;
const MAX_DELAY_S = 30 * 60;
const MAX_NETWORK_DELAY_S = 5 * 60;
const MAX_RETRY_AFTER_S = 60 * 60;
const MAX_JITTER_FRACTION = 0.2;

export function shouldPoll(state: BackoffState, nowMs: number): boolean {
  return state.retryNotBeforeMs === null || nowMs >= state.retryNotBeforeMs;
}

/** Backoff seconds after N consecutive failures. jitterFraction: 0..0.2. */
export function backoffDelayS(
  consecutiveFailures: number,
  failure: BackoffFailure,
  jitterFraction = 0
): number {
  if (consecutiveFailures <= 0) return 0;
  const cap = failure.kind === "network" ? MAX_NETWORK_DELAY_S : MAX_DELAY_S;
  const exponent = Math.min(consecutiveFailures - 1, 16); // avoid pow overflow
  let delay = Math.min(BASE_DELAY_S * 2 ** exponent, cap);
  if (failure.kind === "rateLimited" && failure.retryAfterSeconds && failure.retryAfterSeconds > 0) {
    delay = Math.max(delay, Math.min(failure.retryAfterSeconds, MAX_RETRY_AFTER_S));
  }
  const jitter = Math.min(Math.max(jitterFraction, 0), MAX_JITTER_FRACTION);
  return delay * (1 + jitter);
}

export function recordFailure(
  state: BackoffState,
  failure: BackoffFailure,
  nowMs: number,
  jitterFraction = 0
): BackoffState {
  const failures = state.consecutiveFailures + 1;
  const delayS = backoffDelayS(failures, failure, jitterFraction);
  return { consecutiveFailures: failures, retryNotBeforeMs: nowMs + delayS * 1000 };
}

export function recordSuccess(state: BackoffState): BackoffState {
  return { ...BACKOFF_INITIAL };
}

/**
 * Parse a `Retry-After` header (delta-seconds or IMF-fixdate, RFC 9110 §10.2.3).
 * Returns seconds from now, or null when missing/invalid/<= 0.
 */
export function retryAfterSeconds(headerValue: string | null | undefined, nowMs: number): number | null {
  const raw = (headerValue ?? "").trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const s = Number(raw);
    return s > 0 ? s : null;
  }
  const date = Date.parse(raw); // IMF-fixdate parses via Date.parse
  if (Number.isNaN(date)) return null;
  const s = (date - nowMs) / 1000;
  return s > 0 ? s : null;
}

// ---------------------------------------------------------------------------
// Error classification for a failed usage fetch
// ---------------------------------------------------------------------------

export type FetchFailureKind = "auth" | "rateLimited" | "serverError" | "network" | "unknown";

/** An error carrying a machine-readable classification for retry/error-state logic. */
export class UsageFetchError extends Error {
  kind: FetchFailureKind;
  status?: number;
  retryAfterSeconds?: number | null;
  constructor(kind: FetchFailureKind, message: string, status?: number, retryAfterSeconds?: number | null) {
    super(message);
    this.name = "UsageFetchError";
    this.kind = kind;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds ?? null;
  }
}

export function classifyFailure(err: unknown): BackoffFailure & { kind: FetchFailureKind } {
  if (err instanceof UsageFetchError) {
    if (err.kind === "rateLimited") {
      return { kind: "rateLimited", retryAfterSeconds: err.retryAfterSeconds ?? null };
    }
    if (err.kind === "serverError") return { kind: "serverError" };
    if (err.kind === "network" || err.kind === "auth") return { kind: "network" };
    return { kind: "serverError" };
  }
  // TypeError from fetch() = network/DNS failure in undici.
  if (err instanceof TypeError) return { kind: "network" };
  return { kind: "serverError" };
}
