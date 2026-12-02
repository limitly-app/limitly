import React, { useCallback, useEffect, useState } from "react";
import { Landing } from "./Landing.js";

interface WindowStat {
  used: number;
  limit: number | null;
  pct: number | null;
  resetsAt: string;
  minutesToReset: number;
  perModel: Array<{ model: string; count: number }>;
}
interface Snapshot {
  fiveHour: WindowStat | null;
  weekly: { used: number; limit: number | null; pct: number | null };
  resetGrants: { eligible: boolean } | null;
  useItOrLoseIt: boolean;
  burnRateEta: string | null;
  fetchedAt: string;
}
interface Me {
  connected: boolean;
  window_schedule_hour: number | null;
  snapshot: Snapshot | null;
  health?: { lastError: { kind: string; message: string; at: string } | null; lastSuccessAt: string | null };
  notifications: Array<{ id: number; message: string; created_at: string }>;
}

function fmtCountdown(min: number): string {
  if (min <= 0) return "resetting…";
  const h = Math.floor(min / 60);
  const m = Math.floor(min % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function Bar({ pct, amber }: { pct: number | null; amber?: boolean }) {
  const v = pct === null ? 0 : Math.min(1, pct);
  return (
    <div className={"bar" + (amber ? " amber" : "")}>
      <div style={{ width: `${v * 100}%` }} />
    </div>
  );
}

export function App(): React.ReactElement {
  const [me, setMe] = useState<Me | null>(null);
  const [hour, setHour] = useState<string>("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/me");
      setMe((await res.json()) as Me);
    } catch {
      setMe({ connected: false, window_schedule_hour: null, snapshot: null, notifications: [] });
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  if (me === null) return <p>Loading…</p>;

  if (!me.connected) {
    // Root route for anonymous visitors: marketing landing page. Connecting
    // from it swaps straight into the dashboard (no page navigation).
    return <Landing onConnected={load} />;
  }

  const s = me.snapshot;
  const saveSchedule = async () => {
    const h = hour === "" ? null : Number(hour);
    await fetch("/api/window-schedule", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hour: h }),
    });
    load();
  };

  return (
    <main>
      <h1>Claude Usage</h1>
      <nav className="muted">
        <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/auth/logout">Log out</a>
      </nav>

      {me.health?.lastError && (
        <div className="notif error">
          ⚠️ <strong>Usage fetch {me.health.lastError.kind}</strong> — {me.health.lastError.message}{" "}
          <span className="muted">{fmtTime(me.health.lastError.at)}</span>
          {me.health.lastError.kind === "auth" && (
            <span className="muted"> (token refresh failed — try reconnecting if this persists)</span>
          )}
        </div>
      )}

      {me.notifications.slice(0, 3).map((n) => (
        <div key={n.id} className="notif">
          {n.message} <span className="muted">{fmtTime(n.created_at)}</span>
        </div>
      ))}

      <section className={"card" + (s?.useItOrLoseIt ? " amber" : "")}>
        <h2>5-hour window</h2>
        {s?.fiveHour ? (
          <>
            <Bar pct={s.fiveHour.pct} amber={s.useItOrLoseIt} />
            <p>
              <strong>{Math.round((s.fiveHour.pct ?? 0) * 100)}%</strong> — {s.fiveHour.used}
              {s.fiveHour.limit ? ` / ${s.fiveHour.limit}` : ""} · resets in{" "}
              <strong>{fmtCountdown(s.fiveHour.minutesToReset)}</strong> ({fmtTime(s.fiveHour.resetsAt)})
            </p>
            {s.useItOrLoseIt && (
              <p>
                ⚠️ <strong>Use it or lose it</strong> — your window resets soon with usage remaining.
              </p>
            )}
            {s.burnRateEta && (
              <p className="muted">At this pace: empty ~{fmtTime(s.burnRateEta)}</p>
            )}
            {s.fiveHour.perModel.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Uses</th>
                  </tr>
                </thead>
                <tbody>
                  {s.fiveHour.perModel.map((m) => (
                    <tr key={m.model}>
                      <td>{m.model}</td>
                      <td>{m.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        ) : (
          <p className="muted">No usage data yet — first poll runs shortly.</p>
        )}
      </section>

      <section className="card">
        <h2>Weekly limit</h2>
        {s ? (
          <>
            <Bar pct={s.weekly.pct} />
            <p>
              <strong>{Math.round((s.weekly.pct ?? 0) * 100)}%</strong> — {s.weekly.used}
              {s.weekly.limit ? ` / ${s.weekly.limit}` : ""}
            </p>
            {s.resetGrants && (
              <p className="muted">
                Reset grants (cedar_ember): {s.resetGrants.eligible ? "eligible" : "not eligible"}
              </p>
            )}
          </>
        ) : null}
      </section>

      <section className="card">
        <h2>Start my window at…</h2>
        <p className="muted">
          Fires one tiny API call (claude-haiku, 1 token) at the chosen time to start the 5-hour clock.
        </p>
        <select value={hour} onChange={(e) => setHour(e.target.value)}>
          <option value="">off</option>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {String(h).padStart(2, "0")}:00
            </option>
          ))}
        </select>{" "}
        <button onClick={saveSchedule}>Save</button>
        {me.window_schedule_hour !== null && (
          <p className="muted">Scheduled: {String(me.window_schedule_hour).padStart(2, "0")}:00 daily</p>
        )}
      </section>
    </main>
  );
}
