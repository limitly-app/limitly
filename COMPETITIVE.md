# Competitive analysis (Dec 2026)

Sources studied from source (cloned under `.competitors/`): **ccusage** (19.7k★),
**Claude-Code-Usage-Monitor** (8.8k★), **Usage4Claude** (~400★), **claude-usage-widget**.

## Quick verdict vs us

| | What they do better | What we do better |
| --- | --- | --- |
| **ccusage** | Deep local-JSONL cost/token accounting, pricing tables, blazing Rust binary, huge plugin ecosystem | We read the **official OAuth usage API** (no local files needed, works for web/Cowork usage, real `limit` from Anthropic, not estimates). Server-hosted, no install. |
| **Claude-Code-Usage-Monitor** | Beautiful live TUI, block/session analysis, P90 limit auto-detection from history, multi-provider, timezone handling | Same as above: TUI needs to run where Claude Code runs; we track the account itself from the API. |
| **Usage4Claude** | **Best-in-class polling engineering** (smart adaptive refresh 4-level state machine, exponential backoff honoring `Retry-After`, jitter), macOS-native polish, multi-provider (Codex) | Cross-platform web + CLI instead of macOS-only. |
| **claude-usage-widget** | Dead-simple browser extension, zero install | It scrapes session cookies against claude.ai ToS; we use sanctioned OAuth. Also our data survives closing the browser. |

## What we adopted from them (this round)

1. **Adaptive smart polling** (`packages/core/src/adaptive.ts`, from Usage4Claude's
   `SmartRefreshPolicy`): a 4-level state machine — while usage changes, poll at the
   base interval (`POLL_MINUTES`); after 3/6/12 consecutive unchanged rounds, demote to
   3×/6×/10× the interval; any utilization change snaps back to ACTIVE. Per account,
   keyed on 5h %, 5h raw count, and weekly %.
2. **Failure backoff** (from Usage4Claude's `UsageFetchBackoffPolicy`): 429/5xx/network
   failures back off exponentially 1 → 30 min (network capped at 5 min so an offline
   server recovers fast), with 0–20% delay-only jitter and `Retry-After` honored
   (delta-seconds and HTTP-date, capped 1 h). One success resets fully. Fixes the real
   trap: fixed-interval retries keep renewing a 429 for hours.
3. **Auth-failure retry with clear error states**: `fetchUsage` now classifies failures
   (`auth` / `rateLimited` / `serverError` / `network`); a 401/403 triggers one forced
   token refresh (`Store.forceRefreshToken`) and a single retry; persistent failures are
   surfaced per-account via `/api/me` → `health.lastError` and rendered on the dashboard.
4. **Parsing edge cases** (from the Monitor's `official.py` guards): percentages are
   sanitized — non-finite/negative/epoch-sized values become "unknown" instead of
   rendering garbage (Claude Code bug #52326 leaked an epoch into `used_percentage`);
   100–101% is a rounding artifact and clamps to 100%.
5. **Burn-rate accuracy**: ETA only projects after 10 min of window data (the first two
   requests no longer project "empty at 9:03 AM"), and never projects past the window
   reset (the quota resets anyway). `statusline` recomputes the countdown from the reset
   time vs `now` instead of a stale stored value, and switches to `resets in 10m` inside
   15 minutes.
6. **Weekly reset time**: computed as the weekly bucket's `started_at + 7d` when the API
   reports it (was always null).
7. **Multi-account**: the store was already multi-account; added `GET /api/accounts` and
   `POST /api/switch` so one browser can list and switch between connected accounts.

## What we deliberately did NOT copy

- **P90 limit auto-detection** (Monitor): only needed when you estimate limits from local
  token counts; we get real limits from the API. If Anthropic ever stops returning
  `limit`, this is the fallback to build (P90 of blocks that visibly hit a known common
  limit).
- **Local JSONL parsing + cost math** (ccusage/Monitor): our users authorize OAuth and we
  read the authoritative usage API; no files to parse. A "cost if pay-as-you-go" figure
  could reuse ccusage's pricing data later.
- **Cookie scraping** (widget): ToS risk, brittle.
- **Codex/other-provider support** (Usage4Claude): good idea, out of scope this round.

## Positioning

ccusage and the Monitor answer "what did my Claude Code sessions cost/burn locally";
Usage4Claude and the widget answer "what does my subscription quota look like right now."
We are the only one that answers the second question **as a hosted web app + CLI over
official OAuth**, with reset notifications, use-it-or-lose-it nudges, and a
window-start scheduler — and now with the same polling/backoff quality as the best
native app.
