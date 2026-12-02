# claude-usage-app

A free **Claude usage tracker** — web app + CLI. Users connect their own Claude account
(same OAuth flow as `claude /login`) and see:

- **5-hour window**: % used + exact reset countdown
- **Weekly limit**: % used
- **Per-model breakdown** for the current window
- **"Your quota just reset"** notification (detected between polls)
- **Amber "use it or lose it" state** when the window resets soon with usage remaining
- **Burn-rate ETA** — "at this pace: empty ~6PM"
- **Window scheduler** — "start my window at 9AM": fires one minimal API call
  (claude-haiku, `max_tokens: 1`) at the chosen time to start the 5-hour clock
- **Statusline mode** — `npx claude-usage statusline` prints one line for Claude Code users
- **Terms / Privacy pages** that honestly state: *we store your access token to fetch
  your usage data* (disclosed retention)

## Monorepo layout (npm workspaces, Node 20+, TypeScript)

| Package | What it is |
| --- | --- |
| `packages/core` | OAuth PKCE flow, usage API client + parser, SQLite store (token rotation is transactional), window-start ping. Tests included. |
| `apps/server` | Express web app: OAuth connect/callback, dashboard (React, bundled with esbuild to `public/app.js`), JSON API, statusline endpoint, usage polling cron, window scheduler. |
| `apps/cli` | `claude-usage` CLI: `statusline`, `login`, `me`. |

## Setup

```bash
npm install --include=dev
npm run build     # tsc for all packages + client bundle
npm test          # OAuth + usage tests (mocked Anthropic endpoints)
```

### Run the web app

```bash
cd apps/server
npm start          # listens on PORT (default 3000)
```

Open `http://localhost:3000`, click **Connect Claude** — a new tab opens the Anthropic
OAuth consent page on claude.com. After you approve, that page **displays an
authorization code**; paste it into the input on the Connect page. You're then
signed in, and the confirmation page shows your **API key** — save it for
CLI/statusline use.

### Use the CLI

```bash
# Option A: via your deployed web app
export CLAUDE_USAGE_SERVER=https://your-app.example.com
export CLAUDE_USAGE_KEY=<key shown after connecting>
npx claude-usage statusline     # → "5h 42% · resets 18:00 · wk 42%"

# Option B: standalone (local OAuth login, tokens cached in ~/.claude-usage.json)
npx claude-usage login
npx claude-usage statusline
npx claude-usage me             # full snapshot as JSON
```

For Claude Code, add to `~/.claude/settings.json`:

```json
{ "statusLine": { "type": "command", "command": "claude-usage statusline" } }
```

## Environment variables (server)

| Var | Default | Notes |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `BASE_URL` | `http://localhost:PORT` | Public origin for links |
| `OAUTH_REDIRECT_URI` | Claude's official `https://platform.claude.com/oauth/code/callback` | Override (rarely needed — Claude only supports its official redirect for the code flow) |
| `DATABASE_PATH` | `./data/claude-usage.db` | SQLite file (dir auto-created) |
| `SESSION_SECRET` | random per boot | HMAC key for session cookies; set it in prod |
| `POLL_MINUTES` | `10` | Usage poll interval per account (min 1) |

## Database

SQLite via `better-sqlite3` (WAL mode). Tables: `accounts` (tokens, api_key,
window schedule), `usage_snapshots` (one row per poll, JSON), `notifications`.
Refresh tokens are **single-use** and rotate on every refresh — the swap runs inside
a SQLite transaction so a crash can never lose the new token.

## Deploy (Railway or any Node host)

1. Point the service at `apps/server` (or a Dockerfile that runs `npm ci && npm run build && npm start` from the repo root, `start` dir `apps/server`).
2. Set `BASE_URL` to the public URL, `SESSION_SECRET` to a random string, and optionally `POLL_MINUTES`.
3. Attach a volume for `DATABASE_PATH` if you want data to survive redeploys (otherwise SQLite resets with the container).
4. No build-time secrets needed — OAuth client id is the public Claude CLI one.

## OAuth / API notes

- Authorize: `https://claude.com/cai/oauth/authorize` with PKCE (S256), client
  id `9d1c250a-e61b-44d9-88ed-5944d1962f5e`, scopes
  `org:create_api_key user:profile user:inference user:sessions:claude_code user:mcp_servers`.
- Token exchange: `POST https://platform.claude.com/v1/oauth/token` (JSON body).
- Usage: `GET https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1`
  with `Authorization: Bearer …`, `anthropic-beta: oauth-2025-04-20`, and
  `User-Agent: claude-cli/2.1.322 (external, cli)` — **without the CLI user-agent
  the cedar_ember reset-grants block reports `eligible: false`** (kept in
  `packages/core/src/usage.ts`).

## Testing

`npm test` runs the core test suite with **fully mocked Anthropic endpoints**
(fetch is injected): PKCE shape, authorize URL params, token exchange/refresh
rotation (and rejection of incomplete responses), usage fetch headers, parsing
(percent, reset countdown, weekly, per-model, reset grants, use-it-or-lose-it,
burn-rate ETA), statusline formatting, and quota-reset detection.

See `roadmap.md` for v2 plans.
