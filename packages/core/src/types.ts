/** Shared types for the Claude usage tracker. */

export interface OAuthTokens {
  access_token: string;
  refresh_token: string;
  /** Seconds until the access token expires, if reported. */
  expires_in?: number;
  /** Any extra fields from the token response (org id, scopes, ...). */
  [key: string]: unknown;
}

export interface PkcePair {
  code_verifier: string;
  code_challenge: string;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** One 5-hour usage window as returned by the usage API. */
export interface UsageWindow {
  /** ISO timestamp of window start. */
  started_at: string;
  /** Usage count in this window (units vary by plan). */
  count: number;
  /** Window limit, if the API reports one. */
  limit?: number;
  /** Per-model counts, if reported. */
  models?: Record<string, number>;
}

export interface ResetGrants {
  eligible: boolean;
  granted_at?: string;
  [key: string]: unknown;
}

/** Raw shape of GET /api/oauth/usage (defensive: unknown fields ignored). */
export interface RawUsage {
  five_hour_windows?: UsageWindow[];
  fiveHourWindows?: UsageWindow[];
  weekly?: {
    current?: UsageWindow;
    previous?: UsageWindow[];
    [key: string]: unknown;
  };
  cedar_ember?: { reset_grants?: ResetGrants; [key: string]: unknown };
  reset_grants?: ResetGrants;
  extra_usage?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Normalized, dashboard-ready view of one usage fetch. */
export interface WindowStat {
  startedAt: string;
  used: number;
  limit: number | null;
  /** Fraction used, 0..1 (null if limit unknown). */
  pct: number | null;
  resetsAt: string;
  /** Minutes until reset (negative if already past). */
  minutesToReset: number;
  perModel: Array<{ model: string; count: number }>;
}

export interface UsageSnapshot {
  fiveHour: WindowStat | null;
  /** Recent windows, newest first. */
  recentWindows: WindowStat[];
  weekly: { used: number; limit: number | null; pct: number | null; resetsAt: string | null; minutesToReset: number | null };
  resetGrants: ResetGrants | null;
  extraUsage: Record<string, unknown> | null;
  /** True when the window resets soon with meaningful usage left (amber state). */
  useItOrLoseIt: boolean;
  /** Projected time the 5h window is exhausted at current burn rate, if computable. */
  burnRateEta: string | null;
  fetchedAt: string;
}
