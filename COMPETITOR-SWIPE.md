# Claude Usage-Tracker Competitor Swipe File

Research date: Dec 2, 2026. Sources: live sites and GitHub READMEs of every active competitor found. Purpose: extract what's proven to work in this exact market so our landing page starts from the best known patterns, not from zero.

---

## Market snapshot

Two tiers exist:

1. **Terminal/CLI reporters (free, open source, huge stars)** — ccusage (19.7k), Claude-Code-Usage-Monitor (8.8k)
2. **Menu-bar/dashboard apps** — Usagebar ($9 paid), Claude Tracker, UsageNow, CodeBurn, OpenUsage, claumon, usage (getusage.app), ClaudeUsageBar, claude-usage-tray

Key market facts:
- The dominant emotional hook across every winner is **"never hit the wall / get locked out mid-task."** Pain, not analytics.
- Almost everything is **local-first, open source, free**. Paid is rare (Usagebar $9 one-time is the notable exception).
- Multi-provider breadth (Codex, Grok, Cursor, Gemini, etc.) is the main 2026 differentiator; Claude-only is now table stakes.
- **Predictions/forecasts** (claumon's Bayesian model, Claude Tracker's "on pace to end at 88%", Usage4Claude's Pace graph) are the emerging premium feature.

---

## Competitor 1: Usagebar (usagebar.com)

**Type:** macOS menu bar app, $9 one-time (free tier exists). The only paid product — and the cleanest landing page.

- **Headline/subhead (their words):** "Track Claude Code Usage from Your Menu Bar" / "A macOS menu bar app that tracks your Claude Code 5-hour and weekly usage limits. See reset timers, get notifications, and never hit the wall unexpectedly."
- **Feature list (exact wording):**
  - "Live usage percentage for both the rolling 5-hour window and the weekly window, visible without switching apps."
  - "Reset timers showing exactly when your next usage window opens."
  - "Smart notifications at 50%, 75%, and 90% usage, plus a warning when the session context window is running low."
  - "Model awareness so you can drop to Sonnet or Haiku for lighter work and save Opus for when it matters."
  - "Secure auth through your existing Claude Code credentials in Keychain — no API key to paste, no separate login."
- **Pricing:** $9 one-time, lifetime updates; free tier available.
- **Design language:** Minimal, screenshot-forward, plain language ("so you know whether to start that refactor now or wait"). No jargon, no emoji spam.
- **Install/onboarding:** Download from site; zero-config — reads Keychain creds Claude Code already stores. "No account to create and no data leaves your machine."
- **Social proof:** Weak on the page itself. Compensates with SEO content moat: blog on usage limits/token costs, a free Claude Code course, a companion screenshot app (Quickshot), plus `llms.txt` and a release API — an entire content ecosystem around one paid app.
- **Best steal:** the "who it is for" framing — "If you have ever lost momentum waiting hours for a limit to reset, this is the problem Usagebar solves." Risk-reversal + specific pain + implied empathy in three sentences.
- **Gaps:** Claude-only; no history/charts; no web/terminal view; no forecast ("will I make it?" unanswered).

## Competitor 2: ccusage (github.com/ccusage/ccusage, 19.7k stars)

**Type:** Free MIT-licensed CLI reporter, `npx ccusage@latest`. The category leader by adoption.

- **Headline:** "Analyze coding (agent) CLI token usage and costs from local data." + one-liner **`npx ccusage`** right in the GitHub About.
- **Feature framing:** Emoji-bulleted list (~30 items) — "📊 Daily Report… 💰 Cost Tracking… ⏰ 5-Hour Blocks Report… 🚀 Statusline Summaries…". Key rhetorical move: every feature is a *verb phrase about output the user sees*, not internal architecture.
- **Killer positioning move:** a **"Supported Sources" table of 20 coding agents** (Claude, Codex, OpenCode, Gemini, Grok, …) each with a focused command (`ccusage codex daily`). Breadth = moat, presented as a scannable table not prose.
- **Badge strategy:** Socket badge, npm version, npm downloads, DeepWiki, "Mentioned in Awesome Claude Code", Trendshift, sponsor logos, star-history chart. Trust/credibility wall.
- **Install UX:** `npx ccusage@latest` above the fold; every alternative (bunx, pnpm dlx, nix, PR-preview builds) documented. Zero-friction by design.
- **Privacy messaging:** entire "Telemetry" section: "Official releases send at most one usage ping per UTC day… Nothing from your agent logs is sent." Pre-empts the #1 objection for log-reading tools.
- **Gaps:** terminal-only (no glanceable always-on view), no notifications, no forecasting, reports are point-in-time not live.

## Competitor 3: Usage4Claude (f-is-h, 423 stars)

**Type:** Free SwiftUI menu bar app (Claude + Codex).

- **Headline:** "Track your Claude and Codex subscription usage from the menu bar."
- **Feature framing:** The most *specification-complete* README in the market: exact color gradients per limit type (with hex swatches), two graph styles (Ring and Pace — "Above the diagonal means usage is outpacing time"), smart refresh cadence ("about a tenth of the requests" while idle), notification thresholds configurable 50–100% in 5% steps, multi-account/multi-org with aliases, 6 languages.
- **Best steal — the Pace graph concept:** "plots each limit against elapsed time, with a diagonal marking even consumption. Above the diagonal means usage is outpacing time; below means there is headroom." Genuinely novel, instantly understandable value framing.
- **Trust messaging:** explicit privacy section (sandbox, Keychain, no analytics, no server) and a "Not planned" roadmap — openly narrowing scope ("doing these two well rather than becoming a general usage dashboard") as a trust signal.
- **Weakness:** docs read like an owner's manual. No landing page marketing whatsoever; hero image is a static screenshot dump.
- **Gaps:** Claude+Codex only, macOS only, no cost reporting, no forecasting.

## Competitor 4: Claude-Code-Usage-Monitor (Maciek-roboblog, 8.8k stars)

**Type:** Free Python terminal monitor (Rich TUI).

- **Headline:** "Real-time Claude Code usage monitor with predictions and warnings" + v4.0 framing "A privacy-first Claude Usage-Ops companion."
- **Feature framing (v4.0, their exact words):** "Official-limit trust layer… Provenance labels… Machine-readable protocol… Persistent usage warehouse… Forecasting and pace… Multi-source input… Rich UI parity."
- **Best steal — provenance labeling:** "exported and displayed numbers distinguish `official`, `local_estimate`, `experimental`, and `unknown` confidence." In a market where every competitor guesses your limits, labeling *how you know* is a differentiated trust story.
- **Second steal — plan intelligence:** Custom plan "automatically adapts to your usage patterns by analyzing all your sessions from the last 192 hours… P90 analysis… 95% confidence in limit detection." ML-ish language lands well with this audience.
- **Weakness:** massively over-documented (2,000+ line README with full parameter tables and dependency lists). Personas ("Morning Developer", "Night Owl Coder") are good; the wall of CLI flags is not.
- **Install:** `uv tool install claude-monitor`, with 5 command aliases (cmonitor, ccm…).

## Competitor 5: claumon (fabioconcina, 17 stars)

**Type:** Free Go dashboard (local web UI + VS Code extension). Tiny adoption, best *marketing brain* in the market.

- **Headline (their words):** "See where your Claude Code limits are headed before you hit them — and manage everything Claude Code leaves on your machine."
- **Marketing angle:** statistically rigorous forecasting. "Forecasts you can check. Projected utilization at reset with an 80% credible interval and ETA-to-threshold, from an empirical-Bayes model refit daily on your own usage history. The model is published (MODEL.pdf) and benchmarked out-of-sample with proper scoring rules — not a burn-rate extrapolation or a percentile heuristic."
- **Best steal — the problem/gap framing:** "Anthropic's usage analytics dashboard is for Team and Enterprise org admins; it is not available to individual Pro or Max plans… What you get personally (/usage) shows where you stand right now — but no history, no per-session costs, and no idea where you're heading before the limit hits. claumon is that missing personal dashboard."
- **Second steal — honest comparison table in prose:** names ccusage directly and compliments it ("excellent for quick cost reports") while positioning around what it lacks. Classy and credible.
- **Also:** measured-vs-estimated framing ("rate limits measured from the OAuth usage API rather than estimated"), "Single binary, zero config, one browser tab", "No Node, no Python, no build step."
- **Gaps:** no menu-bar presence, low stars, web UI is heavier than a glance.

## Competitor 6: Discovered sites worth swiping

### Claude Tracker (claudetracker.com) — best overall landing page
- **Headline formula:** "Know how much Claude you have left." / "shows every Claude limit, when it resets, and **whether you'll run out first**."
- **Best-in-market move:** the hero shows **a realistic mock UI reading with pace projection**: "44% of the 5-hour session resets in 2h 30m… **On pace to end the session at 88%**" — showing the answer to the real question ("will I make it?") before any feature list.
- Section headers are short verb phrases: "Where you already look." / "Everything it does." / "Tracks your limits."
- Social proof: "3,822 Download" counter, "Made by Hamed Elfayome and 41 contributors", Product-Hunt-style badges.
- Install: `brew install --cask claude-usage-tracker` copy-paste block under the fold.
- Trust: "Not affiliated with Anthropic" disclaimer; FAQ answers "Is Claude Tracker the same as Claude Usage Tracker?" (they renamed — names matter here).

### CodeBurn (codeburn.app) — best pricing/feature-copy voice
- **Headline:** "Your AI Bill, Itemized." (best 3-word value prop in the market)
- Subhead verbs: "To tell **shipped work from waste**, matching every dollar to the commits and PRs it produced… **Fixed, not just flagged**, with your whole setup graded A to F, every fix applied for you, and an undo for each one."
- Install: giant `npx codeburn` in a terminal window in the hero. "Also on Homebrew."
- Credibility: "CodeBurn is a member of Anthropic's Claude Startups program" + stargazer logos. 42 tools supported ("42 and counting").
- Trust: "local or combined across your machines" — multi-machine sync is rare; nobody else offers it.

### UsageNow (usagenow.com)
- Hook: exhaustive provider list (23 tools) in the first sentence; honesty as positioning: "**When a value isn't reported, UsageNow says so instead of inventing it.**" Strong anti-BS trust line.
- Popover mock in hero: "Codex 58% left 4d 1h / Claude Code 61% left 3d 4h", "Last 30 days ≈ $1,218.29 · 2.24B tokens" — showing the exact numbers a user will see.

### OpenUsage (openusage.ai)
- **Headline:** "Every AI limit, one glance away." Sub: "What's closest to running out comes **first**, so nothing cuts you off mid-task."
- Best steal — "weather station" metaphor: "OpenUsage does all the measuring. Your status line, your editor, your agents? They just read the forecast with the openusage command, as JSON." One `openusage` CLI emits a stable JSON schema other tools consume — an ecosystem play nobody else has.
- "Build without token anxiety." — best emotional one-liner found.
- Privacy with teeth: "it can hide your usage from the menu bar while you share your screen."

### usage / getusage.app (aqua5230)
- "like a **battery percentage for tokens**" — best single metaphor in the market.
- "No LLM API calls, so **watching your quota never costs you tokens**." — clever counter-positioning vs API-polling apps.
- "Early warning — nudges you at 70% context" / status-line: "The number turns yellow at 50% and red at 80%."
- Fun differentiators: 16 visual panel themes (Matrix rain, Windows 95, retro newspaper), "Plush Pals keep an eye on your quota" — personality works in this market.
- Install section titled "Install in 10 seconds. 4 ways to get it running." with RECOMMENDED badge on Homebrew.

### ClaudeUsageBar (claudeusagebar.com)
- "#1 Product of the Day on Product Hunt" badge in hero — launch-driven social proof.
- "Simple by design. Everything you need, nothing you don't." + spec-style trust row: "Secure · macOS 12+ · Lightweight". "Under 5MB. Minimal CPU and memory footprint."
- Threshold flexibility: notifications at "25%, 50%, 75%, and 90%" — advertises configurability via concrete numbers.

### claude-usage-tray (claude-usage-tray.app)
- Interactive hero: "Drag the ring or move the sliders" — let visitors *feel* the gauge before installing. Best demo pattern found.
- Icon semantics explained: "The outer arc is your 5-hour session, sweeping clockwise as you use it. The dot in the middle is your weekly usage."
- "Made on Linux first" — under-served OS as positioning.
- Color thresholds standardized across the market: yellow 50%, orange 75%, red 90%.

---

## THE SWIPE FILE — what to copy

### Best headline formulas (proven in this market)
1. **Plain + pain:** "Track your Claude Code usage from your menu bar. See reset timers, get notifications, and **never hit the wall unexpectedly**." (Usagebar)
2. **Future-tense forecast:** "See where your limits are headed **before you hit them**." (claumon) / "…and **whether you'll run out first**." (Claude Tracker)
3. **Bill framing:** "Your AI Bill, Itemized." (CodeBurn)
4. **Breadth framing:** "Every AI limit, one glance away." (OpenUsage)
5. **Recommended formula for us:** outcome + glanceability + forecast. e.g. "Know how much Claude you have left — and whether you'll make it to the end of your session." Never lead with "usage analytics."

### Best subhead / value-prop lines (steal these patterns)
- "so you know whether to start that refactor now or wait" (Usagebar — decision, not data)
- "Stop guessing if you're about to hit the rate limit mid-refactor." (usage)
- "like a battery percentage for tokens" (usage)
- "Build without token anxiety." (OpenUsage)
- "If you have ever lost momentum waiting hours for a limit to reset, this is the problem [product] solves." (Usagebar)
- "What you get personally shows where you stand right now — but no history, no per-session costs, and no idea where you're heading before the limit hits." (claumon — name the gap in Anthropic's own /usage, then be the answer)

### Best feature-description style
- Verb-first, output-focused: "View token usage and costs aggregated by date" (ccusage). Never describe internals in the feature list.
- Concrete numbers everywhere: thresholds ("yellow at 50%, orange at 75%, red at 90%"), refresh ("once a minute while usage moves"), sizes ("under 5MB"), confidence ("80% credible interval").
- Provenance/honesty as a *feature*: "UsageNow says so instead of inventing it" / ccusage's telemetry disclosure. Trust copy converts in this privacy-paranoid audience.

### Best screenshot / hero layout
1. Winner: **Claude Tracker's hero** — realistic mock UI with a real reading including a pace projection ("On pace to end the session at 88%"), plus a menu-bar strip and a terminal statusline showing the *same* reading — "Where you already look" as section header. Show your number in 3 surfaces at once.
2. claumon's pattern: dashboard screenshot + focused forecast screenshot, each with a one-line caption explaining what the reader is seeing.
3. claude-usage-tray: **interactive hero** (drag the ring) — if feasible, nothing else converts the concept faster.
4. Always show a *plausible real reading* (44%, resets in 2h 30m) — never a blank state.

### Best install / onboarding UX
- Copy-paste command block in the hero or immediately under it: `npx <tool>` (CodeBurn) or `brew install --cask …` (Claude Tracker, usage). One command, copy button.
- "Install in 10 seconds. 4 ways to get it running." — enumerate every path with a RECOMMENDED badge (usage).
- Zero-config claims: "Single binary, zero config" / "no API key to paste, no separate login" / "reads the credentials Claude Code already stores."

### Best pricing framing
- $9 one-time + "lifetime updates" (Usagebar) — the only paid competitor; developer tools in this niche hate subscriptions. If we charge: one-time, priced against "one wasted hour locked out."
- Everyone else: free/open-source with GitHub Sponsors/Ko-fi — social proof and content moats replace revenue.

### Best social proof mechanics
- GitHub star count + star-history chart (ccusage), download counter (Claude Tracker), "41 contributors", "Member of Anthropic's Claude Startups program" (CodeBurn), "Mentioned in Awesome Claude Code" badge (everyone), "npx <name>" as the About line.
- Product Hunt "#1 Product of the Day" badge (ClaudeUsageBar) — worth doing at launch.

### Best trust/privacy copy
- "No telemetry, no accounts, no uploads" / "Nothing from your agent logs is sent" / "local-first" / "Not affiliated with Anthropic" / SECURITY.md listing every outbound request (usage) / published telemetry dashboard (ccusage).

---

## Gaps nobody fills (our openings)

1. **Forecast + menu bar + multi-provider in one product.** Forecasts live only in claumon (web UI, 17 stars); menu-bar apps mostly show only "now."
2. **Cross-machine sync/rollup.** Only CodeBurn hints at it ("combined across your machines"). Nobody does teams.
3. **Windows + Linux menu-bar parity with macOS polish.** claude-usage-tray is the only serious one.
4. **"Will I make it?" answered at a glance in the menu bar** — Claude Tracker does pace in the popover; no one leads with it in the bar itself.
5. **Notifications that act, not just warn** — "drop to Sonnet now" suggestions (Usagebar gestures at it with "model awareness"; nobody closes the loop).
6. **Clean marketing for a polished product.** The two best-engineered tools (Usage4Claude, ccusage) have the worst landing experiences; the two best landing pages wrap modest products. That intersection is open.
7. **A published, honest accuracy story for forecasts** (claumon's MODEL.pdf pattern) — rare and persuasive.
