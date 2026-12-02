/**
 * Background schedulers:
 *  1. Usage polling — SMART ADAPTIVE (competitive study: Usage4Claude's
 *     smart refresh + fetch backoff). Each account polls at POLL_MINUTES while
 *     its usage is changing; when usage is unchanged for consecutive rounds
 *     the interval steps down progressively (3x/6x/10x). Failures (429/5xx/
 *     network) back off exponentially 1→30 min (5 min cap for network), and a
 *     server Retry-After is honored. Any usage change snaps back to ACTIVE.
 *  2. Window scheduler — every minute, fire the minimal haiku ping for
 *     accounts whose chosen "start my window at H:00" hour has arrived.
 */
import type { Store, UsageSnapshot } from "@claude-usage/core";
import { startWindow, SmartPollPolicy, classifyFailure, recordFailure, recordSuccess, shouldPoll, BACKOFF_INITIAL } from "@claude-usage/core";
import type { BackoffState } from "@claude-usage/core";

interface AccountPollState {
  smart: SmartPollPolicy;
  backoff: BackoffState;
  nextDueMs: number;
}

export function startSchedulers(
  store: Store,
  pollAccount: (store: Store, accountId: string) => Promise<unknown>
): void {
  const baseMinutes = Math.max(1, Number(process.env.POLL_MINUTES ?? 10));
  const baseMs = baseMinutes * 60_000;
  const states = new Map<string, AccountPollState>();

  function stateFor(accountId: string): AccountPollState {
    let s = states.get(accountId);
    if (!s) {
      s = { smart: new SmartPollPolicy(), backoff: BACKOFF_INITIAL, nextDueMs: 0 };
      states.set(accountId, s);
    }
    return s;
  }

  /** Utilization signals fed to the smart policy (0..1, null ignored). */
  function utilizations(snapshot: unknown): Record<string, number | null> {
    const s = snapshot as UsageSnapshot | null;
    if (!s) return {};
    return {
      "5h": s.fiveHour?.pct ?? null,
      "5h-used": s.fiveHour ? s.fiveHour.used / 1000 : null, // catch used-count drift when pct is null
      weekly: s.weekly.pct,
    };
  }

  const pollAccountOnce = async (accountId: string) => {
    const st = stateFor(accountId);
    const nowMs = Date.now();
    if (!shouldPoll(st.backoff, nowMs) || nowMs < st.nextDueMs) return;
    try {
      const snapshot = await pollAccount(store, accountId);
      st.smart.update(utilizations(snapshot));
      st.backoff = recordSuccess(st.backoff);
      st.nextDueMs = nowMs + st.smart.intervalMs(baseMs);
    } catch (err) {
      const failure = classifyFailure(err);
      st.backoff = recordFailure(st.backoff, failure, nowMs, Math.random() * 0.2);
      st.nextDueMs = st.backoff.retryNotBeforeMs ?? nowMs + baseMs;
      console.error(`[poll] account ${accountId} (${failure.kind}):`, String(err));
    }
  };

  const pollAll = async () => {
    for (const account of store.listAccounts()) {
      await pollAccountOnce(account.id);
    }
  };
  // First poll shortly after boot, then tick frequently; each account's own
  // schedule (smart interval + backoff) decides whether it actually fires.
  setTimeout(pollAll, 5_000).unref();
  setInterval(pollAll, Math.min(30_000, baseMs)).unref();

  const windowTick = async () => {
    const now = new Date();
    const account = store.dueWindowPing(now);
    if (!account) return;
    try {
      const accessToken = await store.getValidAccessToken(account);
      await startWindow({ access_token: accessToken });
      store.markWindowFired(account.id, now.toISOString().slice(0, 10));
      store.addNotification(account.id, "window_started", `5h window started at ${now.toISOString()}`);
      console.log(`[window] started window for account ${account.id}`);
    } catch (err) {
      console.error(`[window] ping failed for ${account.id}:`, String(err));
      // Mark fired anyway to avoid retrying every minute all hour.
      store.markWindowFired(account.id, now.toISOString().slice(0, 10));
    }
  };
  setInterval(windowTick, 60_000).unref();
}
