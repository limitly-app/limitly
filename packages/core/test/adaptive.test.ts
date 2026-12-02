import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SmartPollPolicy,
  MODE_MULTIPLIER,
  shouldPoll,
  backoffDelayS,
  recordFailure,
  recordSuccess,
  retryAfterSeconds,
  classifyFailure,
  UsageFetchError,
  BACKOFF_INITIAL,
} from "../src/adaptive.js";

const NOW = 1_700_000_000_000;

// ---------------------------------------------------------------------------
// SmartPollPolicy
// ---------------------------------------------------------------------------

test("smart policy stays active while usage changes", () => {
  const p = new SmartPollPolicy();
  for (let i = 0; i < 10; i++) {
    p.update({ "5h": (i % 5) / 100 });
  }
  assert.equal(p.currentMode, "active");
  assert.equal(p.intervalMs(10 * 60_000), 10 * 60_000);
});

test("smart policy demotes after 3/6/12 unchanged rounds and snaps back on change", () => {
  const p = new SmartPollPolicy();
  p.update({ "5h": 0.4 }); // seed
  // 3 unchanged rounds: active → idleShort
  p.update({ "5h": 0.4 }); p.update({ "5h": 0.4 }); p.update({ "5h": 0.4 });
  assert.equal(p.currentMode, "idleShort");
  // 6 more unchanged: idleShort → idleMedium
  for (let i = 0; i < 6; i++) p.update({ "5h": 0.4 });
  assert.equal(p.currentMode, "idleMedium");
  // 12 more: idleMedium → idleLong (terminal)
  for (let i = 0; i < 12; i++) p.update({ "5h": 0.4 });
  assert.equal(p.currentMode, "idleLong");
  // any change > 1pp snaps back to active
  p.update({ "5h": 0.42 });
  assert.equal(p.currentMode, "active");
});

test("smart policy ignores sub-1% jitter as unchanged", () => {
  const p = new SmartPollPolicy();
  p.update({ "5h": 0.4 });
  const changed = p.update({ "5h": 0.405 }); // 0.5pp — noise
  assert.equal(changed, false);
});

test("smart policy interval grows per mode", () => {
  const p = new SmartPollPolicy();
  const base = 60_000;
  assert.equal(p.intervalMs(base), base);
  p.update({ "5h": 0.4 });
  for (let i = 0; i < 3; i++) p.update({ "5h": 0.4 });
  assert.equal(p.intervalMs(base), base * MODE_MULTIPLIER.idleShort);
  for (let i = 0; i < 6; i++) p.update({ "5h": 0.4 });
  assert.equal(p.intervalMs(base), base * MODE_MULTIPLIER.idleMedium);
});

// ---------------------------------------------------------------------------
// Backoff
// ---------------------------------------------------------------------------

test("backoff doubles 1→30 min, respects Retry-After, resets on success", () => {
  assert.equal(backoffDelayS(1, { kind: "serverError" }), 60);
  assert.equal(backoffDelayS(2, { kind: "serverError" }), 120);
  assert.equal(backoffDelayS(5, { kind: "serverError" }), 16 * 60);
  assert.equal(backoffDelayS(50, { kind: "serverError" }), 30 * 60); // capped
  // Retry-After honored up to 1h
  assert.equal(backoffDelayS(1, { kind: "rateLimited", retryAfterSeconds: 600 }), 600);
  assert.equal(backoffDelayS(1, { kind: "rateLimited", retryAfterSeconds: 2 * 3600 }), 3600);
  // network errors cap at 5 min
  assert.equal(backoffDelayS(9, { kind: "network" }), 5 * 60);
  // jitter only delays
  assert.equal(backoffDelayS(1, { kind: "serverError" }, 0.2), 72);
});

test("recordFailure / shouldPoll / recordSuccess lifecycle", () => {
  let st = BACKOFF_INITIAL;
  assert.equal(shouldPoll(st, NOW), true);
  st = recordFailure(st, { kind: "serverError" }, NOW);
  assert.equal(shouldPoll(st, NOW), false);
  assert.equal(shouldPoll(st, NOW + 61_000), true);
  st = recordSuccess(st);
  assert.deepEqual(st, BACKOFF_INITIAL);
});

test("retryAfterSeconds parses delta-seconds and HTTP dates, rejects junk", () => {
  assert.equal(retryAfterSeconds("30", NOW), 30);
  assert.equal(retryAfterSeconds("0", NOW), null);
  assert.equal(retryAfterSeconds("", NOW), null);
  assert.equal(retryAfterSeconds("inf", NOW), null);
  const future = new Date(NOW + 120_000).toUTCString();
  const v = retryAfterSeconds(future, NOW);
  assert.ok(v !== null && v > 100 && v < 140, `got ${v}`);
  assert.equal(retryAfterSeconds(new Date(NOW - 60_000).toUTCString(), NOW), null); // past
});

// ---------------------------------------------------------------------------
// classification
// ---------------------------------------------------------------------------

test("classifyFailure maps UsageFetchError kinds to backoff failures", () => {
  assert.deepEqual(classifyFailure(new UsageFetchError("rateLimited", "x", 429, 120)), {
    kind: "rateLimited",
    retryAfterSeconds: 120,
  });
  assert.equal(classifyFailure(new UsageFetchError("serverError", "x", 500)).kind, "serverError");
  assert.equal(classifyFailure(new UsageFetchError("network", "x")).kind, "network");
  assert.equal(classifyFailure(new TypeError("fetch failed")).kind, "network");
  // auth failures back off lightly (network cap), not the full 30 min
  const auth = classifyFailure(new UsageFetchError("auth", "x", 401));
  assert.equal(auth.kind, "network");
});
