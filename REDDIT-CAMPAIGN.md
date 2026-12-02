# Limitly — Reddit Launch Campaign

Everything below is copy-paste ready. Post order: r/ClaudeAI launch → (2–3 days later) r/ClaudeCode CLI post → seeded "user discovery" post ~a week later, once organic comments exist to piggyback on.

---

## 1. r/ClaudeAI launch post (TokenEater formula)

**Subreddit:** r/ClaudeAI
**Flair:** if "Tool/Resource" or similar exists, use it. Otherwise none.

### Title

> I got rate-limited 20 minutes before a deadline because I had no idea my 5-hour window was almost up, so now I'm the guy with a Claude usage tracker

### Body

I'm the idiot in this story. I was deep in a refactor, Claude was crushing it, everything's going great — and then "You've reached your usage limit" with 4 hours left on the clock. I'd burned the whole window on the first half of the task and had no clue.

The worst part: I'd actually hit the cap with quota left over from the PREVIOUS window that expired unused. Free tokens, gone, because I didn't know the clock.

So I built Limitly. It's a Claude usage tracker:

- 5-hour window percentage — live, so you can actually pace yourself
- Weekly limit tracking
- Per-model breakdown (how much of your life is Opus, be honest)
- Exact reset countdown (down to the minute)
- An amber "use it or lose it" warning when a window is about to expire with quota still in it. This alone saved me whole windows this month.
- Burn-rate ETA: "at this pace you'll hit your cap at 6:04pm" — so you can decide whether to downshift models
- Alerts when your quota resets

[SCREENSHOT — a real usage dashboard showing: window at 73%, reset countdown, per-model bars, and one amber "use it or lose it" warning. Real data, not a mockup.]

It's free. No card, no trial, no "free for 14 days then we quietly charge you." There's a $9 one-time Pro (multi-account + CSV export) because hosting isn't free, but the tracker itself is free forever.

Full disclosure: I'm not even a real frontend dev. Claude built most of the UI and I mostly pointed at things and said "make that less ugly." Do with that information what you will.

Would genuinely love feedback — especially what you'd want on the dashboard that isn't there. If you've ever refreshed the usage page mid-conversation like a maniac, tell me what you were looking for.

---

## 2. r/ClaudeCode post (2–3 days later, different angle)

**Subreddit:** r/ClaudeCode

### Title

> I kept guessing when my 5-hour window reset mid-refactor, so I built a statusline that shows it

### Body

You know the feeling. You're 40 minutes into a session, Claude Code is flying, and somewhere in the back of your head: "how much window do I have left? Is it worth starting this next task or should I switch to Sonnet first?"

I was alt-tabbing to check usage like it was my second job. So I built Limitly, and the part you'll care about is the statusline output:

- Window percentage + exact reset countdown, right in your statusline
- Amber "use it or lose it" flag when the window's about to expire with quota still in it
- Burn-rate ETA — "at this pace you hit your cap at 6:04pm" — so you can pace the heavy stuff instead of getting capped mid-refactor

[SCREENSHOT — Claude Code terminal with the statusline visible: `Limitly: 73% | resets 1:42 | Opus 61%` — real terminal, real numbers.]

Config looks like:

```
limitly statusline --format "{window_pct} | resets {reset_in} | {top_model} {top_model_pct}"
```

(Run `npx claude-usage statusline` — it outputs one line like: "5h 62% · resets 14:32 · wk 41%")

There's also a full dashboard with weekly limits, per-model breakdown, reset alerts, and a 5-hour window scheduler — you can say "start my window at 9am" so the clock aligns with when you actually work instead of whenever you happened to open the app.

Free, no card, no trial. $9 one-time Pro for multi-account and CSV export, if you're the kind of person who has a work account AND a personal account (sorry).

Built by a backend dev whose UI was mostly written by Claude itself. What would you want in the statusline? Genuinely asking — I'll add the good ones.

---

## 3. Reddit Ads copy (promoted post)

**Headline (under 100 chars):**

> I hit my Claude cap 20 min before a deadline. Built a tracker so it stops happening. Free, no card.

**Body (under 300 chars):**

> Limitly shows your 5-hour window %, weekly limits, exact reset countdown, and warns you when quota's about to expire unused. Burn-rate ETA tells you when you'll get capped. Free forever, no card, no trial.

---

## 4. First 5 comment replies (have ready, post fast)

### Q: "Does it work with Claude Code?"

> Yes — Claude Code usage is the main thing it tracks, since that's what eats windows fastest. There's also a statusline output so you can see window % and reset countdown without leaving the terminal.

### Q: "Is it free?"

> Yes, free forever, no card, no trial. The only paid thing is $9 one-time for Pro (multi-account + CSV export). The tracker itself — window %, countdowns, burn rate, alerts — is all free.

### Q: "How is this different from ccusage?"

> Honestly, ccusage is great at what it does (parsing local session logs). Limitly is forward-looking rather than retrospective: live window percentage, exact reset countdowns, "use it or lose it" warnings when a window's about to expire with quota left, burn-rate ETA to your cap, and push alerts when quota resets. Plus the 5-hour scheduler so the window aligns with your actual work hours. If ccusage is your statement, Limitly is your speedometer.

### Q: "Does it store my credentials?"

> Yes — it needs your credentials to fetch your usage, and it stores them on the server (in SQLite, encrypted at rest). That's how every connected app works — same as when you link your GitHub to a CI service. You can revoke access anytime from Claude's settings. Full details in the privacy policy.

### Q: "Open source?"

> Not fully — the client is a free download and the core tracker is free forever, but the source isn't public right now. I know that's a dealbreaker for some here, fair enough. The $9 Pro (multi-account + CSV export) is what pays for hosting, and the free tier is genuinely free, no card required.

*(Adjust this reply if/when Limitly open-sources — don't claim it preemptively.)*

---

## 5. Seeded "user discovery" post

**Subreddit:** r/ClaudeAI (post ~a week after launch, from an account with real history, not a fresh one)
**Rule:** must be a genuine usage screenshot from a real account — this only works if the numbers are real.

### Title

> My usage tracker just told me I burned $187 of Claude tokens this month and honestly I needed to hear it

### Body

Was vaguely aware I was using Claude a lot. Was not aware it was this much.

[Screenshot — real Limitly dashboard: monthly total, per-model breakdown showing Opus dominating, one particularly ugly week.]

The per-model breakdown is what got me. Turns out I was sending trivial stuff to Opus because I never switched models after the "hard" part of the task was done. The tracker also flags when your 5-hour window is about to expire with quota left — I was losing a window's worth of usage almost every day because it expired overnight and I never noticed.

Two small changes: default model to Sonnet, and actually use the windows instead of letting them expire. Bill's already down and I'm somehow getting MORE done.

Not my app, to be clear — found it here a while back ([link to launch post or product page]) and it's become the tab I check more than Slack. Free, in case anyone's wondering, which is why I'm comfortable shilling it unprompted.

---

## 6. BHW DM to thaaz/Lesina Eva (posting service)

> Hey — rush job. Need a post live in r/ClaudeAI within 3 hours. Content is fully written, title + body, I'll send it the moment you confirm. It's a tool launch (free Claude usage tracker, dev-builder angle, no marketing fluff). Will pay a rush bonus on top of your rate. Can you take it? Need it posted from an aged account with activity, not a fresh one.
