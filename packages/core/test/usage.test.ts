import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchUsage, parseUsage, statusline, detectReset, USAGE_URL } from "../src/usage.js";
import { UsageFetchError } from "../src/adaptive.js";
import type { FetchLike, RawUsage, UsageSnapshot } from "../src/types.js";

const NOW = new Date("2026-12-02T15:00:00Z");
const WIN_START = "2026-12-02T13:00:00Z"; // resets 18:00Z → 180 min from NOW

function fixture(): RawUsage {
  return {
    five_hour_windows: [
      {
        started_at: WIN_START,
        count: 42,
        limit: 100,
        models: { "claude-sonnet-4-5": 30, "claude-opus-4-1": 12 },
      },
      { started_at: "2026-12-02T08:00:00Z", count: 95, limit: 100 },
    ],
    weekly: { current: { started_at: "2026-11-30T00:00:00Z", count: 210, limit: 500 } },
    cedar_ember: { reset_grants: { eligible: true, granted_at: "2026-12-01T09:00:00Z" } },
    extra_usage: { included: true },
  };
}

test("fetchUsage sends Bearer + beta header + CLI user-agent", async () => {
  let seen: { url: string; headers: Record<string, string> } | null = null;
  const fetchImpl: FetchLike = async (url, init) => {
    seen = { url, headers: init!.headers as Record<string, string> };
    return new Response(JSON.stringify(fixture()), { status: 200 });
  };
  const raw = await fetchUsage({ access_token: "tok", fetchImpl });
  assert.equal(seen!.url, USAGE_URL);
  assert.equal(seen!.headers.authorization, "Bearer tok");
  assert.equal(seen!.headers["anthropic-beta"], "oauth-2025-04-20");
  assert.equal(seen!.headers["user-agent"], "claude-cli/2.1.322 (external, cli)");
  assert.equal(raw.cedar_ember!.reset_grants!.eligible, true);
});

test("parseUsage computes 5h %, reset countdown, weekly, models, grants", () => {
  const s = parseUsage(fixture(), NOW);
  assert.ok(s.fiveHour);
  assert.equal(s.fiveHour.pct, 0.42);
  assert.equal(s.fiveHour.minutesToReset, 180);
  assert.equal(s.fiveHour.resetsAt, "2026-12-02T18:00:00.000Z");
  assert.equal(s.weekly.used, 210);
  assert.equal(s.weekly.pct, 0.42);
  assert.deepEqual(s.fiveHour.perModel, [
    { model: "claude-sonnet-4-5", count: 30 },
    { model: "claude-opus-4-1", count: 12 },
  ]);
  assert.equal(s.resetGrants!.eligible, true);
  assert.deepEqual(s.extraUsage, { included: true });
  assert.equal(s.recentWindows.length, 2);
});

test("use-it-or-lose-it when window resets within 30 min with usage left", () => {
  const raw = fixture();
  raw.five_hour_windows = [{ started_at: "2026-12-02T14:45:00Z", count: 20, limit: 100 }];
  const s = parseUsage(raw, NOW); // resets 19:45, 285 min out... window started 14:45, resets 19:45
  // 285 min → not amber. Make one 10 min from reset:
  const raw2 = fixture();
  raw2.five_hour_windows = [{ started_at: "2026-12-02T10:20:00Z", count: 20, limit: 100 }];
  const s2 = parseUsage(raw2, NOW); // resets 15:20 → 20 min out, 80 left ≥ 5%
  assert.equal(s.useItOrLoseIt, false);
  assert.equal(s2.useItOrLoseIt, true);
});

test("burn-rate ETA projects exhaustion time", () => {
  // 42 used in 2h elapsed → 21/h; 58 left → ~2.76h → ~17:46Z
  const s = parseUsage(fixture(), NOW);
  assert.ok(s.burnRateEta);
  const eta = new Date(s.burnRateEta!);
  const diffMin = (eta.getTime() - NOW.getTime()) / 60000;
  assert.ok(diffMin > 150 && diffMin < 180, `eta ${s.burnRateEta}`);
});

test("statusline prints 5h pct, reset time, weekly pct", () => {
  const s = parseUsage(fixture(), NOW);
  const line = statusline(s, NOW);
  assert.match(line, /^5h 42% · resets \d{2}:\d{2} · wk 42%$/);
});

test("statusline handles empty usage", () => {
  const s = parseUsage({}, NOW);
  assert.equal(statusline(s, NOW), "5h –");
});

test("detectReset flags a fresh window after a used one", () => {
  const prev = parseUsage(fixture(), NOW);
  const nextRaw = fixture();
  nextRaw.five_hour_windows = [{ started_at: "2026-12-02T18:00:00Z", count: 0, limit: 100 }];
  const next = parseUsage(nextRaw, new Date("2026-12-02T18:01:00Z"));
  assert.equal(detectReset(prev, next), true);
  assert.equal(detectReset(prev, prev), false);
  assert.equal(detectReset(null, next), false);
});

// ---------------------------------------------------------------------------
// Competitive-study parsing edge cases
// ---------------------------------------------------------------------------

test("pct clamps 100–101% rounding artifacts and drops bogus values", () => {
  const raw = fixture();
  raw.five_hour_windows = [{ started_at: WIN_START, count: 100, limit: 100 }]; // exactly 100%
  const s = parseUsage(raw, NOW);
  assert.equal(s.fiveHour!.pct, 1); // exact
  const raw2 = fixture();
  raw2.five_hour_windows = [{ started_at: WIN_START, count: 101, limit: 100 }]; // 101% → clamp
  assert.equal(parseUsage(raw2, NOW).fiveHour!.pct, 1);
  const raw3 = fixture();
  raw3.five_hour_windows = [{ started_at: WIN_START, count: 1_700_000_000, limit: 100 }]; // epoch leak
  assert.equal(parseUsage(raw3, NOW).fiveHour!.pct, null);
  const raw4 = fixture();
  raw4.five_hour_windows = [{ started_at: WIN_START, count: NaN, limit: 100 }];
  assert.equal(parseUsage(raw4, NOW).fiveHour!.pct, 0); // NaN count → 0 used, not a crash
  const raw5 = fixture();
  raw5.five_hour_windows = [{ started_at: WIN_START, count: 42, limit: NaN }];
  assert.equal(parseUsage(raw5, NOW).fiveHour!.pct, null); // NaN limit → unknown
});

test("weekly reset computed as start + 7 days when started_at present", () => {
  const s = parseUsage(fixture(), NOW);
  assert.equal(s.weekly.resetsAt, "2026-12-07T00:00:00.000Z");
  const empty = parseUsage({}, NOW);
  assert.equal(empty.weekly.resetsAt, null);
});

test("burn-rate ETA needs 10+ min of window data and never passes reset", () => {
  // Window started 4 min ago → no ETA yet (avoid absurd early projection).
  const fresh = fixture();
  fresh.five_hour_windows = [{ started_at: "2026-12-02T14:56:00Z", count: 2, limit: 100 }];
  const s1 = parseUsage(fresh, NOW);
  assert.equal(s1.burnRateEta, null);
  // Enormous burn rate: ETA clamped at the window reset time.
  const hot = fixture();
  hot.five_hour_windows = [{ started_at: "2026-12-02T10:00:00Z", count: 99, limit: 100 }];
  const s2 = parseUsage(hot, NOW); // window started 10:00, resets 15:00 = NOW
  assert.equal(s2.burnRateEta, "2026-12-02T15:00:00.000Z");
});

test("fetchUsage classifies 401/429/500/network failures with Retry-After", async () => {
  const mk = (status: number, headers?: Record<string, string>): FetchLike =>
    async () => new Response("boom", { status, headers });
  await assert.rejects(
    fetchUsage({ access_token: "t", fetchImpl: mk(401) }),
    (e: unknown) => e instanceof UsageFetchError && e.kind === "auth" && e.status === 401
  );
  await assert.rejects(
    fetchUsage({ access_token: "t", fetchImpl: mk(429, { "retry-after": "120" }) }),
    (e: unknown) => e instanceof UsageFetchError && e.kind === "rateLimited" && e.retryAfterSeconds === 120
  );
  await assert.rejects(
    fetchUsage({ access_token: "t", fetchImpl: mk(503) }),
    (e: unknown) => e instanceof UsageFetchError && e.kind === "serverError"
  );
  const netFail: FetchLike = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(
    fetchUsage({ access_token: "t", fetchImpl: netFail }),
    (e: unknown) => e instanceof UsageFetchError && e.kind === "network"
  );
});

test("statusline switches to a countdown when reset is ≤ 15 minutes out", () => {
  const raw = fixture();
  raw.five_hour_windows = [{ started_at: "2026-12-02T10:20:00Z", count: 20, limit: 100 }];
  const s = parseUsage(raw, NOW); // resets 15:20 → 20 min out
  const reset = new Date("2026-12-02T15:20:00Z"); // statusline renders local wall time
  const hh = String(reset.getHours()).padStart(2, "0");
  const mm = String(reset.getMinutes()).padStart(2, "0");
  assert.match(statusline(s, NOW), new RegExp(`resets ${hh}:${mm}`));
  const later = new Date("2026-12-02T15:10:00Z"); // 10 min out
  assert.match(statusline(s, later), /resets in 10m/);
});
