import React, { useState } from "react";

/**
 * "Connect Claude" flow that keeps the user on the current page:
 * 1. Fetch { authorize_url, state } from /auth/connect?format=json.
 * 2. Open the authorize URL in a NEW tab (target=_blank).
 * 3. Show a paste-your-code form inline; submit POSTs to /auth/callback.
 */
export function ConnectClaude({ onConnected }: { onConnected: () => void }): React.ReactElement {
  const [state, setState] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setError(null);
    try {
      const res = await fetch("/auth/connect?format=json");
      if (!res.ok) throw new Error(`connect failed (${res.status})`);
      const data = (await res.json()) as { authorize_url: string; state: string };
      setState(data.state);
      window.open(data.authorize_url, "_blank", "noopener");
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state || !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/auth/callback?format=json", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: code.trim(), state }),
      });
      if (!res.ok) throw new Error((await res.text()) || `failed (${res.status})`);
      onConnected();
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
      setBusy(false);
    }
  };

  if (state === null) {
    return (
      <>
        <button className="btn-primary" onClick={start}>
          Connect Claude
        </button>
        {error && <p className="error">{error}</p>}
        <p className="muted small">
          Opens Claude's authorization page in a new tab. Runs the same OAuth flow as{" "}
          <code>claude /login</code>. We store your access token to fetch your usage — see{" "}
          <a href="/terms">Terms</a> and <a href="/privacy">Privacy</a>.
        </p>
      </>
    );
  }

  return (
    <form className="paste-form" onSubmit={submit}>
      <p>
        A new tab opened asking you to authorize this app on claude.com. After you approve,{" "}
        <strong>that page shows an authorization code</strong> — copy it, close the tab, and paste it
        here:
      </p>
      <input type="hidden" name="state" value={state} />
      <input
        type="text"
        name="code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="paste the code shown on the authorization page"
        autoFocus
        autoComplete="off"
      />
      <button className="btn-primary" type="submit" disabled={busy || !code.trim()}>
        {busy ? "Connecting…" : "Submit code"}
      </button>
      {error && <p className="error">{error}</p>}
      <p className="muted small">
        Didn't open?{" "}
        <a href="/auth/connect" target="_blank" rel="noopener">
          Open the authorization page
        </a>{" "}
        (then come back here).
      </p>
    </form>
  );
}

const FEATURES: Array<{ title: string; body: string }> = [
  {
    title: "5-hour window",
    body: "Live percentage for the rolling 5-hour session, with an exact countdown to the next window.",
  },
  {
    title: "Weekly limit",
    body: "Your weekly cap alongside the 5-hour one, so a long week never surprises you on Friday.",
  },
  {
    title: "Per-model breakdown",
    body: "See where your uses go — Opus vs Sonnet vs Haiku — so you can drop a tier when it matters.",
  },
  {
    title: "Reset alerts",
    body: "Notifications at 50%, 75%, and 90% usage, plus a ping the moment your quota resets.",
  },
  {
    title: "Use it or lose it",
    body: "Nudges you when a window is about to reset with usage still on the table.",
  },
  {
    title: "Burn-rate ETA",
    body: "Forecasts when you'll hit the wall at your current pace — before you hit it.",
  },
  {
    title: "Window scheduler",
    body: "Start your 5-hour clock at a chosen time with one tiny scheduled call.",
  },
  {
    title: "Statusline CLI",
    body: "A one-line reading for your terminal prompt, via a simple statusline endpoint.",
  },
];

export function Landing({ onConnected }: { onConnected: () => void }): React.ReactElement {
  return (
    <div className="landing">
      <header className="landing-nav">
        <span className="logo">◔ limitly</span>
        <span className="muted small">Open source · Not affiliated with Anthropic</span>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <h1>Never hit the wall unexpectedly.</h1>
          <p className="sub">
            The battery percentage for your Claude tokens. Free, real-time tracking of your Claude Code
            5-hour and weekly limits — reset alerts, burn-rate forecasts, and use-it-or-lose-it
            nudges.
          </p>
          <ConnectClaude onConnected={onConnected} />
        </div>

        <div className="hero-mock" aria-hidden="true">
          <div className="mock-titlebar">
            <span></span>
            <span></span>
            <span></span>
            &nbsp;claude-usage — 5-hour window
          </div>
          <div className="mock-body">
            <div className="mock-row">
              <strong>62%</strong> of 5h window
              <span className="muted">· resets in 2h 14m</span>
            </div>
            <div className="bar">
              <div style={{ width: "62%" }}></div>
            </div>
            <div className="mock-row small muted">
              Weekly: 38% · Opus 4 · Sonnet 12 · Haiku 3
            </div>
            <div className="mock-row small">On pace to end the session at 88%</div>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>Everything it tracks.</h2>
        <div className="features">
          {FEATURES.map((f) => (
            <div key={f.title} className="feature">
              <h3>{f.title}</h3>
              <p className="muted">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2>Install in 10 seconds.</h2>
        <pre className="install">
          <code>$ npx limitly</code>
        </pre>
        <p className="muted">
          No account to create. Reads the credentials Claude Code already stores — nothing to paste.
        </p>
      </section>

      <section className="section">
        <h2>Pricing.</h2>
        <div className="pricing">
          <div className="price-card">
            <h3>Free</h3>
            <p className="price">Free forever.</p>
            <p className="muted">No credit card. No trial clock.</p>
            <ul>
              <li>5-hour + weekly tracking</li>
              <li>Reset alerts &amp; nudges</li>
              <li>Burn-rate ETA</li>
              <li>Statusline CLI</li>
            </ul>
          </div>
          <div className="price-card pro">
            <h3>Pro</h3>
            <p className="price">$9 once.</p>
            <p className="muted">Lifetime updates. No subscription.</p>
            <ul>
              <li>Everything in Free</li>
              <li>Multi-account</li>
              <li>Historical reports</li>
              <li>CSV export</li>
              <li>Priority support</li>
            </ul>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <span className="badge">◇ Open source</span>
        <nav className="muted">
          <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a>
        </nav>
        <span className="muted small">Not affiliated with Anthropic.</span>
      </footer>
    </div>
  );
}
