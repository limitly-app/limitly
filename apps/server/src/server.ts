/**
 * Express server: OAuth flow, dashboard API, statusline endpoint, and the
 * two schedulers (usage polling every POLL_MINUTES, window-start pings every
 * minute).
 *
 * Env:
 *   PORT                 (default 3000)
 *   DATABASE_PATH        (default ./data/claude-usage.db)
 *   BASE_URL            public origin, e.g. https://usage.example.com
 *   OAUTH_REDIRECT_URI   override (default Claude's official
 *                       https://platform.claude.com/oauth/code/callback — the
 *                       platform code flow: the user pastes the code shown on
 *                       that page back into this app)
 *   POLL_MINUTES        usage poll interval per account (default 10)
 */
import express from "express";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import {
  Store,
  buildAuthorizeUrl,
  exchangeCode,
  generatePkce,
  DEFAULT_REDIRECT_URI,
  fetchUsage,
  statusline,
  detectReset,
  startWindow,
  UsageFetchError,
} from "@claude-usage/core";
import type { RawUsage } from "@claude-usage/core";
import { startSchedulers } from "./scheduler.js";

const PORT = Number(process.env.PORT ?? 3000);
const DATABASE_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "claude-usage.db");
mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`;
// Claude only supports its official redirect for the code flow; the user pastes
// the code displayed at that page back here. Do NOT point this at localhost.
const REDIRECT_URI = process.env.OAUTH_REDIRECT_URI ?? DEFAULT_REDIRECT_URI;

const store = new Store(DATABASE_PATH);

// In-memory PKCE state (code_verifier ↔ state). Single-process is fine for v1.
const pendingFlows = new Map<string, { code_verifier: string; redirect_uri: string }>();

// Trivial signed-cookie session: cookie value "<accountId>.<hmac>".
import { createHmac, timingSafeEqual } from "node:crypto";
const SESSION_SECRET = process.env.SESSION_SECRET ?? randomBytes(32).toString("hex");

function sign(accountId: string): string {
  return `${accountId}.${createHmac("sha256", SESSION_SECRET).update(accountId).digest("hex")}`;
}
function verify(cookie: string | undefined): string | null {
  if (!cookie) return null;
  const idx = cookie.lastIndexOf(".");
  if (idx < 0) return null;
  const id = cookie.slice(0, idx);
  const expected = sign(id);
  if (expected.length !== cookie.length) return null;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(cookie)) ? id : null;
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "..", "public")));
app.use((req, _res, next) => {
  // cookie parsing without an extra dep
  const raw = req.headers.cookie ?? "";
  (req as any).sessionAccountId = undefined;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === "cu_session") (req as any).sessionAccountId = verify(v.join("="));
  }
  next();
});

// ---- OAuth (Claude platform code flow) ----
// /auth/connect opens Claude's authorize page in a new tab and shows a form
// where the user pastes the authorization code displayed on
// platform.claude.com/oauth/code/callback. That code is POSTed back to
// /auth/callback and exchanged for tokens.
app.get("/auth/connect", (req, res) => {
  const state = randomBytes(16).toString("hex");
  const pkce = generatePkce();
  pendingFlows.set(state, { code_verifier: pkce.code_verifier, redirect_uri: REDIRECT_URI });
  const authorizeUrl = buildAuthorizeUrl({ code_challenge: pkce.code_challenge, state, redirect_uri: REDIRECT_URI });
  // JSON mode: the dashboard fetches this, opens the authorize URL in a NEW
  // tab itself, and shows the paste-code form inline. HTML mode is the
  // full-page fallback.
  if (req.query.format === "json") {
    return res.json({ authorize_url: authorizeUrl, state });
  }
  res.setHeader("content-type", "text/html");
  res.send(
    `<html><head><title>Connect Claude</title></head>` +
      `<body style="font-family:system-ui;max-width:48ch;margin:3rem auto">` +
      `<h1>Connect Claude</h1>` +
      `<p>A new tab should have opened asking you to authorize this app on claude.com.</p>` +
      `<script>window.open(${JSON.stringify(authorizeUrl)}, "_blank", "noopener");</script>` +
      `<noscript><p><a href="${authorizeUrl}">Open the authorization page</a> (opens in this tab; come back here afterwards).</p></noscript>` +
      `<p>After you approve, that page shows an <strong>authorization code</strong>.` +
      ` Paste it below (the part before any “#…” suffix is enough):</p>` +
      `<form method="POST" action="/auth/callback">` +
      `<input type="hidden" name="state" value="${state}">` +
      `<input type="text" name="code" placeholder="paste the code shown on the authorization page" ` +
      `style="width:100%;padding:0.5rem" autofocus autocomplete="off">` +
      `<p><button type="submit">Submit code</button></p>` +
      `</form>` +
      `<p><a href="/">← back to dashboard</a></p>` +
      `</body></html>`
  );
});

app.post("/auth/callback", async (req, res) => {
  // The code is displayed (not redirected) to the user on
  // platform.claude.com/oauth/code/callback; anything after a "#" is a
  // fragment suffix, not part of the code.
  const code = String(req.body?.code ?? req.query.code ?? "").split("#")[0].trim();
  const state = String(req.body?.state ?? req.query.state ?? "");
  const flow = pendingFlows.get(state);
  if (!code || !flow) {
    return res.status(400).send("Missing code or unknown state — restart from /auth/connect.");
  }
  pendingFlows.delete(state);
  try {
    const tokens = await exchangeCode({
      code,
      code_verifier: flow.code_verifier,
      state,
      redirect_uri: flow.redirect_uri,
    });
    const account = store.createAccount(tokens, null, null);
    res.setHeader("set-cookie", `cu_session=${sign(account.id)}; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax`);
    if (req.query.format === "json") {
      // Dashboard inline flow: the page is already showing the paste form.
      return res.json({ ok: true, api_key: account.api_key, connected: true });
    }
    // Also surface the API key once for CLI/statusline use.
    res.setHeader("content-type", "text/html");
    res.send(
      `<html><body><p>Connected! You can close the authorization tab.</p>` +
        `<p>CLI / statusline key (save it): <code>${account.api_key}</code></p>` +
        `<p><a href="/">Open dashboard</a></p></body></html>`
    );
  } catch (err) {
    res.status(502).send(`Token exchange failed: ${String(err)}`);
  }
});

// Legacy GET callback kept for any old links: show the paste-code form again.
app.get("/auth/callback", (_req, res) => res.redirect(302, "/auth/connect"));

app.get("/auth/logout", (req, res) => {
  res.setHeader("set-cookie", "cu_session=; Path=/; Max-Age=0");
  res.redirect("/");
});

// ---- API (session or `?key=<api_key>` for the CLI) ----
function currentAccount(req: express.Request) {
  const key = String(req.query.key ?? req.headers["x-api-key"] ?? "");
  if (key) return store.getAccountByKey(key);
  const id = (req as any).sessionAccountId as string | undefined;
  return id ? store.getAccount(id) : null;
}

app.get("/api/me", (req, res) => {
  const account = currentAccount(req);
  if (!account) return res.status(401).json({ error: "not connected" });
  const snapshot = store.latestSnapshot(account.id);
  const health = getAccountHealth(account.id);
  res.json({
    connected: true,
    display_name: account.display_name,
    window_schedule_hour: account.window_schedule_hour,
    snapshot,
    health,
    notifications: store.notificationsSince(account.id, new Date(Date.now() - 7 * 86400_000).toISOString()),
  });
});

// ---- multi-account: list connected accounts + switch the browser session ----
app.get("/api/accounts", (req, res) => {
  const id = (req as any).sessionAccountId as string | undefined;
  res.json({
    accounts: store.listAccounts().map((a) => ({
      id: a.id,
      display_name: a.display_name,
      connected_at: a.created_at,
      current: a.id === id,
    })),
  });
});

app.post("/api/switch", (req, res) => {
  const id = String(req.body?.account_id ?? req.query.account_id ?? "");
  const account = store.getAccount(id);
  if (!account) return res.status(404).json({ error: "unknown account" });
  res.setHeader(
    "set-cookie",
    `cu_session=${sign(account.id)}; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax`
  );
  res.json({ ok: true, account_id: account.id });
});

app.post("/api/window-schedule", (req, res) => {
  const account = currentAccount(req);
  if (!account) return res.status(401).json({ error: "not connected" });
  const hour = req.body?.hour;
  if (hour !== null && (typeof hour !== "number" || hour < 0 || hour > 23 || !Number.isInteger(hour))) {
    return res.status(400).json({ error: "hour must be an integer 0-23 or null" });
  }
  store.setWindowSchedule(account.id, hour);
  res.json({ ok: true, window_schedule_hour: hour });
});

app.post("/api/poll", async (req, res) => {
  const account = currentAccount(req);
  if (!account) return res.status(401).json({ error: "not connected" });
  const snapshot = await pollAccount(store, account.id);
  res.json({ ok: true, snapshot });
});

// One-line output for `npx claude-usage statusline` (plain text).
app.get("/api/statusline", async (req, res) => {
  const account = currentAccount(req);
  if (!account) return res.status(401).send("not connected");
  const snapshot = store.latestSnapshot(account.id);
  if (!snapshot) return res.send("5h –");
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.send(statusline(snapshot) + "\n");
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get("/terms", (_req, res) =>
  res.send(
    `<html><body style="font-family:system-ui;max-width:60ch;margin:2rem auto">
      <h1>Terms of Service</h1>
      <p>Free service. You connect your own Anthropic/Claude account via OAuth; we fetch <em>your</em> usage data on your behalf.</p>
      <p>We store your access and refresh tokens to poll your usage. You can disconnect at any time by emailing us, which deletes your tokens and data.</p>
      <p>No warranty. Not affiliated with Anthropic.</p>
      <p><a href="/">← back</a></p></body></html>`
  )
);
app.get("/privacy", (_req, res) =>
  res.send(
    `<html><body style="font-family:system-ui;max-width:60ch;margin:2rem auto">
      <h1>Privacy Policy</h1>
      <p><strong>What we store:</strong> your OAuth access token, refresh token, account id, and the usage snapshots we fetch for you.</p>
      <p><strong>Why:</strong> we store your access token to fetch your usage data (every few minutes) so your dashboard stays current. Refresh tokens are required to keep access without re-login.</p>
      <p><strong>Retention:</strong> kept until you disconnect. Deleting your account removes all tokens and snapshots.</p>
      <p><strong>What we don't do:</strong> we don't read your conversations, don't send messages on your behalf (except the single 1-token window-start ping you explicitly schedule), and never sell data.</p>
      <p><a href="/">← back</a></p></body></html>`
  )
);


app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "..", "..", "public", "index.html")));

// ---- poll one account now (shared with the scheduler) ----

/** Per-account health surfaced to the dashboard (in-memory; not sensitive). */
export interface AccountHealth {
  lastError: { kind: string; message: string; at: string } | null;
  lastSuccessAt: string | null;
}
const accountHealth = new Map<string, AccountHealth>();
export function getAccountHealth(accountId: string): AccountHealth {
  return accountHealth.get(accountId) ?? { lastError: null, lastSuccessAt: null };
}

export async function pollAccount(store: Store, accountId: string) {
  const account = store.getAccount(accountId);
  if (!account) return null;
  const health = getAccountHealth(accountId);
  try {
    const accessToken = await store.getValidAccessToken(account);
    let raw: RawUsage;
    try {
      raw = await fetchUsage({ access_token: accessToken });
    } catch (err) {
      // Auth rejected on a token we thought was fresh: force one refresh-token
      // rotation and retry once. If the refresh also fails, the error
      // propagates as a clear auth error state.
      if (err instanceof UsageFetchError && err.kind === "auth") {
        const fresh = await store.forceRefreshToken(store.getAccount(accountId)!);
        raw = await fetchUsage({ access_token: fresh });
      } else {
        throw err;
      }
    }
    const prev = store.latestSnapshot(accountId);
    const snapshot = store.saveRaw(accountId, raw);
    if (prev && detectReset(prev, snapshot)) {
      store.addNotification(accountId, "quota_reset", "Your 5-hour quota just reset 🎉");
    }
    accountHealth.set(accountId, { lastError: null, lastSuccessAt: snapshot.fetchedAt });
    return snapshot;
  } catch (err) {
    const kind = err instanceof UsageFetchError ? err.kind
      : /refresh/i.test(String(err)) ? "auth"
      : "unknown";
    health.lastError = { kind, message: String(err instanceof Error ? err.message : err), at: new Date().toISOString() };
    accountHealth.set(accountId, health);
    throw err;
  }
}
export { store, app };

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`claude-usage web listening on ${BASE_URL} (db: ${DATABASE_PATH})`);
    startSchedulers(store, pollAccount);
  });
}
