/**
 * Usage API client and parser.
 *
 * GET https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1
 * Headers: Authorization: Bearer <token>, anthropic-beta: oauth-2025-04-20,
 * and — critically — User-Agent: claude-cli/2.1.322 (external, cli).
 * Without the CLI user-agent the cedar_ember reset-grants block reports
 * eligible:false.
 */
import { retryAfterSeconds, UsageFetchError } from "./adaptive.js";
import type { FetchLike, RawUsage, UsageSnapshot, UsageWindow, WindowStat } from "./types";

export const USAGE_URL = "https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1";
export const USAGE_HEADERS = {
  authorization: "", // set per call
  "anthropic-beta": "oauth-2025-04-20",
  "user-agent": "claude-cli/2.1.322 (external, cli)",
} as Record<string, string>;

export async function fetchUsage(opts: {
  access_token: string;
  fetchImpl?: FetchLike;
}): Promise<RawUsage> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(USAGE_URL, {
      headers: {
        ...USAGE_HEADERS,
        authorization: `Bearer ${opts.access_token}`,
      },
    });
  } catch (err) {
    // fetch() network/DNS failures surface as TypeError in undici.
    if (err instanceof TypeError) {
      throw new UsageFetchError("network", `usage fetch network error: ${String(err)}`);
    }
    throw err;
  }
  if (!res.ok) {
    const body = await res.text();
    const kind = res.status === 401 || res.status === 403 ? "auth"
      : res.status === 429 ? "rateLimited"
      : res.status >= 500 ? "serverError"
      : "unknown";
    throw new UsageFetchError(kind, `usage fetch failed: ${res.status} ${body}`, res.status,
      kind === "rateLimited" ? retryAfterSeconds(res.headers.get("retry-after"), Date.now()) : null);
  }
  return (await res.json()) as RawUsage;
}

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Sanitize a used/limit fraction (0..1).
 * Non-finite values, negatives, and absurd values (an API bug leaking an
 * epoch into a percentage, like Claude Code statusline bug #52326) become
 * null ("unknown"); 100–101% is a rounding artifact and clamps to 1.
 */
function safePct(used: number, limit: number): number | null {
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0 || used < 0) return null;
  const pct = used / limit;
  if (!Number.isFinite(pct)) return null;
  if (pct > 1.01) return null; // bogus value — treat limit as unknown
  return Math.min(pct, 1);
}

function toWindowStat(w: UsageWindow, now: Date): WindowStat {
  const started = new Date(w.started_at);
  const resets = new Date(started.getTime() + FIVE_HOURS_MS);
  const used = Number.isFinite(w.count) ? w.count : 0;
  const limit = typeof w.limit === "number" && Number.isFinite(w.limit) ? w.limit : null;
  return {
    startedAt: w.started_at,
    used,
    limit,
    pct: limit !== null ? safePct(used, limit) : null,
    resetsAt: resets.toISOString(),
    minutesToReset: (resets.getTime() - now.getTime()) / 60000,
    perModel: Object.entries(w.models ?? {})
      .map(([model, count]) => ({ model, count }))
      .sort((a, b) => b.count - a.count),
  };
}

/**
 * Normalize a raw usage response into the dashboard shape:
 * 5h window % + reset countdown, weekly %, per-model breakdown,
 * reset grants, extra usage, "use it or lose it" amber state, and
 * burn-rate ETA ("at this pace: empty ~6PM").
 */
export function parseUsage(raw: RawUsage, now: Date = new Date()): UsageSnapshot {
  const windowsRaw = raw.five_hour_windows ?? raw.fiveHourWindows ?? [];
  const sorted = [...windowsRaw].sort(
    (a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime()
  );
  const recentWindows = sorted.map((w) => toWindowStat(w, now));
  const fiveHour = recentWindows[0] ?? null;

  const weeklyCur = raw.weekly?.current ?? null;
  const weekly = weeklyCur
    ? (() => {
        const used = weeklyCur.count ?? 0;
        const limit = typeof weeklyCur.limit === "number" ? weeklyCur.limit : null;
        // The weekly bucket rolls on a 7-day cycle from its start, when the
        // API tells us when it started.
        let resetsAt: string | null = null;
        const startedMs = Date.parse(weeklyCur.started_at ?? "");
        if (!Number.isNaN(startedMs)) resetsAt = new Date(startedMs + WEEK_MS).toISOString();
        return {
          used,
          limit,
          pct: limit !== null ? safePct(used, limit) : null,
          resetsAt,
          minutesToReset: resetsAt !== null ? (Date.parse(resetsAt) - now.getTime()) / 60000 : null,
        };
      })()
    : { used: 0, limit: null, pct: null, resetsAt: null, minutesToReset: null };

  const resetGrants = raw.cedar_ember?.reset_grants ?? raw.reset_grants ?? null;

  // Burn rate: usage accumulated in the current window / elapsed hours.
  // Guards (competitive study: a fresh window's first requests otherwise
  // project an absurdly early "empty at 9:03AM"):
  //  - only project after 10 minutes of window data;
  //  - never project past the window reset (the quota resets anyway).
  let burnRateEta: string | null = null;
  if (fiveHour && fiveHour.limit && fiveHour.limit > 0 && fiveHour.used > 0) {
    const elapsedMs = now.getTime() - new Date(fiveHour.startedAt).getTime();
    if (elapsedMs >= 10 * 60 * 1000) {
      const ratePerMs = fiveHour.used / elapsedMs;
      const remaining = fiveHour.limit - fiveHour.used;
      const resetMs = new Date(fiveHour.resetsAt).getTime();
      if (remaining > 0 && ratePerMs > 0) {
        const eta = new Date(Math.min(now.getTime() + remaining / ratePerMs, resetMs));
        burnRateEta = eta.toISOString();
      } else if (remaining <= 0) {
        burnRateEta = now.toISOString(); // already empty
      }
    }
  }

  // Amber state: window resets within 30 minutes with meaningful usage left.
  const useItOrLoseIt =
    fiveHour !== null &&
    fiveHour.minutesToReset > 0 &&
    fiveHour.minutesToReset <= 30 &&
    fiveHour.limit !== null &&
    fiveHour.limit - fiveHour.used >= Math.max(1, fiveHour.limit * 0.05);

  return {
    fiveHour,
    recentWindows: recentWindows.slice(0, 24),
    weekly,
    resetGrants,
    extraUsage: raw.extra_usage ?? null,
    useItOrLoseIt,
    burnRateEta,
    fetchedAt: now.toISOString(),
  };
}

/** One-line statusline: "5h 62% · resets 14:32 · wk 41%". */
export function statusline(snapshot: UsageSnapshot, now: Date = new Date()): string {
  const parts: string[] = [];
  if (snapshot.fiveHour) {
    const pct = snapshot.fiveHour.pct;
    parts.push(`5h ${pct === null ? "?" : Math.round(pct * 100)}%`);
    // Recompute from the reset time vs `now`: a stored countdown goes stale.
    const mins = (new Date(snapshot.fiveHour.resetsAt).getTime() - now.getTime()) / 60000;
    if (mins > 0) {
      const reset = new Date(snapshot.fiveHour.resetsAt);
      const hh = String(reset.getHours()).padStart(2, "0");
      const mm = String(reset.getMinutes()).padStart(2, "0");
      // Close to reset (or clock skew): a countdown is more useful than a wall time.
      parts.push(mins <= 15 ? `resets in ${Math.max(1, Math.round(mins))}m` : `resets ${hh}:${mm}`);
    }
  } else {
    parts.push("5h –");
  }
  if (snapshot.weekly.pct !== null) parts.push(`wk ${Math.round(snapshot.weekly.pct * 100)}%`);
  return parts.join(" · ");
}

/** True when the newest window is fresh relative to the previous one — "your quota just reset". */
export function detectReset(prev: UsageSnapshot | null, next: UsageSnapshot): boolean {
  if (!prev?.fiveHour || !next.fiveHour) return false;
  if (prev.fiveHour.startedAt === next.fiveHour.startedAt) return false;
  // A new window started and the old one had usage: quota reset.
  return prev.fiveHour.used > 0;
}
