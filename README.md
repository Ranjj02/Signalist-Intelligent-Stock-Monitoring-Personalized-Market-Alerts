# Signal — a watchlist that tells you what actually changed

Most watchlists show a wall of green and red percentages and leave you to work out
which ones matter. This one answers a narrower question:

**Since you last looked, what deserves your attention, and why?**

---

## Table of contents

- [The core idea](#the-core-idea)
- [The eight signals](#the-eight-signals)
- [Explaining silence](#explaining-silence)
- [Since you last checked](#since-you-last-checked)
- [Sensitivity](#sensitivity)
- [Handling an unreliable dependency](#handling-an-unreliable-dependency)
- [Setup](#setup)
- [Getting every API credential](#getting-every-api-credential)
- [Running the background jobs](#running-the-background-jobs)
- [Seeing the change detection work](#seeing-the-change-detection-work)
- [Architecture](#architecture)
- [Where AI is and isn't used](#where-ai-is-and-isnt-used)
- [Deliberate omissions](#deliberate-omissions)
- [Known limitations](#known-limitations)
- [Project structure](#project-structure)

---

## The core idea

A flat threshold — "flag anything that moved more than 2%" — is wrong. A 2% day is
unremarkable for a small-cap biotech and alarming for a utility. Applying one number
to every symbol produces noise for volatile stocks and silence for quiet ones.

So every move is scored **relative to that symbol's own typical daily volatility**:

```
dailySigma   = annualisedVolatility / sqrt(252)
moveInSigmas = |todaysChange| / dailySigma
```

A 3.5% move on a stock whose normal day is 1.4% is a **2.5-sigma event** and gets
flagged. The same 3.5% on a stock that routinely swings 4% does not.

The volatility figure comes from Finnhub's `3MonthADReturnStd` metric — from an
endpoint the app **already calls and caches for 30 minutes**, so this costs zero
additional API requests.

**No LLM decides what is meaningful.** That judgement is deterministic, auditable and
lives in one pure function (`lib/market/meaningfulChange.ts`) with no fetch, no
database access and no clock. Every flag carries a plain-English reason shown directly
in the UI, so nothing is a black box.

---

## The eight signals

| Signal | Fires when | Weight |
|---|---|---|
| Volatility-relative move | Today's move ≥ 1.5σ (25 pts) or ≥ 2.5σ (50 pts) | 25 / 50 |
| Drift since last review | Movement **before today** ≥ 2.5σ | 35 |
| Near 52-week high | Within 2% of the high | 20 |
| Near 52-week low | Within 2% of the low | 20 |
| Gap open | Opened ≥ 1σ away from the previous close | 15 |
| Volume regime | 10-day average volume ≥ 1.4× the 3-month average | 20 |
| New 52-week extreme | A new high or low was set since your last review | 30 |
| Volatility regime change | Typical daily swing widened or narrowed ≥ 1.4× | 20 / 10 |

Weights sum to a 0–100 attention score: **≥ 50 Needs attention**, **≥ 20 Worth a
look**, otherwise **Quiet**. The list is sorted by that score — the ordering itself is
the recommendation.

Two design notes worth calling out:

**The drift signal measures only the residual.** An earlier version scored the full
since-last-seen change, which double-counted today's move when the user's baseline was
yesterday's close — one event scoring 85 points across two signals. It now subtracts
today's change and scores only what moved while the user was away. There is a unit
test locking this in.

**The volatility-regime weights are asymmetric.** Becoming more volatile (20) is more
actionable than calming down (10). The same position now carries more risk even if the
price hasn't moved.

---

## Explaining silence

Most watchlists can explain an alert. Almost none can explain quiet.

Click the reason text on any row and the breakdown opens. On a flagged symbol it shows
which signals fired, their plain-English reasons and their point contributions. On a
**quiet** symbol it shows every check that ran and how close each one came:

```
Today's move                            43% of threshold
▓▓▓▓▓▓░░░░░░░░░░░░
0.65% is 0.4x this symbol's typical 1.50% day. Needs 1.5x to flag.

Trading volume                          79% of threshold
▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░
10-day volume is 1.11x the 3-month average. Flags at 1.4x.
```

That second bar is the useful part: the stock is quiet, but interest is building. A
binary quiet/loud label hides that entirely.

**"Quiet" here is a measurement, not a default.**

---

## Since you last checked

The hard part of this brief isn't fetching prices — it's knowing what *you* have
already seen.

**Being seen is an explicit act, not a side effect of rendering.** If a page load
marked symbols as seen, the delta would erase itself the instant it appeared, and a
background tab on your phone would silently destroy the diff waiting on your laptop.
So you press **Mark as reviewed** (per row, or in bulk).

The client sends the price it actually rendered; the server does not re-fetch. "Seen"
means you saw *that number* — re-fetching would record a price you never laid eyes on
and silently swallow any move in between.

Snapshots are stored server-side per user, keyed `(userId, symbol)` with a unique
index, written via an idempotent upsert. Two devices racing, or a double-click, are
both harmless. Each snapshot records the price, the change percent, the 52-week high
and low, and the daily sigma — which is what makes the "new extreme" and
"volatility regime" signals possible.

---

## Sensitivity

The brief says the user shouldn't have to enter thresholds. They don't.

They pick a **disposition** — Low, Normal or High — and the engine multiplies its sigma
thresholds accordingly (1.4× / 1.0× / 0.7×). The volatility-relative logic is unchanged;
only the cutoff moves, so the reasoning stays identical and explainable. The near-miss
text updates to show the active threshold.

That's the difference between configuration and personalisation: the user expresses
"show me less noise", and the system does the arithmetic against each symbol's own
behaviour.

---

## Handling an unreliable dependency

Finnhub rate-limits, occasionally 5xxs, and can hang. Every call goes through
`lib/market/fetchWithResilience.ts`:

- **6-second timeout** via `AbortController`, with a fresh controller per attempt.
- **Two retries with jittered exponential backoff.** Jitter matters: without it,
  concurrent callers hitting the same rate limit all retry at the same instant and
  collide again.
- **Retries only what can succeed** — 429, 5xx, timeout, network. Never 404 or 401;
  retrying those only burns quota.
- **Typed errors** (`MarketDataError.kind`) preserved end to end, so the UI can tell a
  delisted symbol from a rate limit. Those need different advice from the user —
  "remove it" versus "wait" — and a generic `Error` would flatten the distinction.

### Caching

`lib/market/quoteCache.ts` is **keyed by symbol, not by user**. Two users watching AAPL
cost one upstream call, not two. That changes the scaling factor from
`users × symbols` to `unique symbols`.

It also de-duplicates **in-flight** requests: ten concurrent misses on a cold symbol
share one upstream call, because the cache stores the promise rather than only the
result.

When upstream fails, a last-good value up to 10 minutes old is served and **labelled as
such** — a slightly stale price with an honest badge beats an empty row.

| Data | TTL | Why |
|---|---|---|
| Quote | 15s (shared cache) | Moves constantly; fresh enough to feel live |
| Company profile | 1h | Names and market caps barely change |
| Financial metrics | 30m | Includes the volatility and 52-week figures |

### Failure isolation

One bad symbol never takes down the page. Each symbol is fetched in its own try/catch
and degrades to your last-seen price with a visible badge, while every other row renders
normally. Route-level `error.tsx` and `not-found.tsx` catch anything that escapes.

### Market session awareness

Finnhub returns Friday's close on a Saturday with a non-zero change percent. Rendering
that as "today's change" implies live data. `lib/market/marketSession.ts` derives the
session state from the clock alone — no API call — and the UI says
*"Markets closed for the weekend — showing Friday's close."* Holidays are a hardcoded
list: a holiday API would be one more dependency that can fail, for data that changes
once a year.

---

## Setup

**Requires:** Node 20+, a MongoDB database, a free Finnhub API key.

```bash
git clone <repo-url>
cd my-stock-screener
npm install
cp .env.example .env     # then fill it in — see the next section
npm run dev
```

Open http://localhost:3000, create an account, and add symbols via the search
(Cmd/Ctrl + K).

**Only two variables are required to run the app:** `MONGODB_URI` and
`NEXT_PUBLIC_FINNHUB_API_KEY`, plus `BETTER_AUTH_SECRET` for sign-in. The Gemini and
email variables are optional — without them the app runs normally and only the
background email features are disabled.

### Available scripts

| Command | Does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests for the change engine |
| `npm run test:db` | Verify the MongoDB connection |

---

## Getting every API credential

Everything below is on a free tier. No card required for any of it.

### 1. MongoDB — `MONGODB_URI` (required)

**Option A — MongoDB Atlas (free, recommended)**

1. Sign up at https://www.mongodb.com/cloud/atlas/register
2. **Create a deployment** → choose the **M0 Free** tier → pick a region → Create.
3. On the "Connect to Cluster" dialog, create a database user. Save the username and
   password — the password appears once.
4. **Network Access** → *Add IP Address* → *Allow access from anywhere* (`0.0.0.0/0`)
   for local development.
5. **Connect** → *Drivers* → copy the connection string. It looks like:

```
mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
```

6. Replace `<username>` and `<password>` with your values and add a database name after
   the host:

```env
MONGODB_URI=mongodb+srv://myuser:mypass@cluster0.xxxxx.mongodb.net/signalist?retryWrites=true&w=majority
```

If your password contains `@ : / ? # [ ] %`, URL-encode it (`@` becomes `%40`).

**Option B — local MongoDB**

```env
MONGODB_URI=mongodb://localhost:27017/signalist
```

Verify either option with `npm run test:db`.

Collections are created automatically on first write: `user`, `session`, `account`
(Better Auth), plus `watchlists`, `watchlistsnapshots` and `preferences`.

### 2. Finnhub — `NEXT_PUBLIC_FINNHUB_API_KEY` (required)

1. Register at https://finnhub.io/register — email and password, no card.
2. The dashboard shows your **API key** immediately.
3. Paste it in:

```env
NEXT_PUBLIC_FINNHUB_API_KEY=your_key_here
```

Free tier gives **60 calls per minute**. This app spends **three calls per symbol**
(quote, profile, metrics), of which two are cached by Next for 30–60 minutes and the
quote is served from a shared 15-second in-process cache. A ten-symbol watchlist is
comfortably inside the limit.

### 3. Better Auth — `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (required)

No signup and no third-party account — Better Auth runs entirely inside the app against
your own MongoDB. You only need to generate a secret.

```bash
openssl rand -base64 32
```

On Windows without OpenSSL:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

```env
BETTER_AUTH_SECRET=the_generated_string
BETTER_AUTH_URL=http://localhost:3000
```

`BETTER_AUTH_URL` must match the origin you actually browse from, or session cookies
won't be set. In production, set it to your deployed URL.

### 4. Google Gemini — `GEMINI_API_KEY` (optional)

Only used by the background email jobs. Skip it and the app works fine.

1. Go to https://aistudio.google.com/apikey
2. Sign in with a Google account → **Create API key** → choose or create a project.
3. Copy the key:

```env
GEMINI_API_KEY=your_key_here
```

The app uses `gemini-2.5-flash-lite`, which is on the free tier. If the call fails, the
digest still sends with raw headlines instead of a summary.

### 5. Gmail for outbound email — `NODEMAILER_EMAIL` / `NODEMAILER_PASSWORD` (optional)

This must be a Gmail **App Password**, not your account password. Google blocks
account passwords for SMTP.

1. Go to https://myaccount.google.com/security
2. Enable **2-Step Verification** if it isn't already — app passwords are unavailable
   without it.
3. Go to https://myaccount.google.com/apppasswords
4. Enter a name (e.g. "Signalist") → **Create**.
5. Copy the 16-character password. Remove the spaces.

```env
NODEMAILER_EMAIL=you@gmail.com
NODEMAILER_PASSWORD=abcdefghijklmnop
```

The `from` address is derived from `NODEMAILER_EMAIL` — Gmail will reject any sender
domain you don't own.

Test the credentials in isolation before wiring up the job:

```bash
node scripts/test-email.mjs
```

It should print `SMTP credentials OK` and send you a test message. `Invalid login`
means the app password is wrong or 2-Step Verification isn't enabled.

### 6. Inngest — no credentials needed locally

For local development Inngest runs entirely from the CLI with no account, no event key
and no signing key. See the next section.

For production you'd sign up at https://inngest.com, create an app, and set
`INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` — not required for anything in this repo.

### Full `.env`

```env
NODE_ENV=development

# --- Required ---
MONGODB_URI=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
NEXT_PUBLIC_FINNHUB_API_KEY=

# --- Optional: background email jobs only ---
GEMINI_API_KEY=
NODEMAILER_EMAIL=
NODEMAILER_PASSWORD=
```

`.env` is gitignored. Never commit it.

---

## Running the background jobs

Two Inngest functions exist: a personalised welcome email on sign-up, and a daily
watchlist news digest summarised by Gemini.

**They are entirely optional.** The watchlist itself has no dependency on them.

To run them locally, start the Inngest dev server in a **second terminal** while
`npm run dev` is running in the first:

```bash
npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
```

Open http://localhost:8288. Both functions should appear under **Functions**.

**Requires `inngest >= 3.54.0`.** Earlier versions are refused by the dev server with
`sdk_version_denied` (CVE-2026-42047). Note that `inngest@4.x` is a breaking API change
and is *not* compatible with this codebase — the pinned range is `^3.54.0`.

The digest runs on a cron (`TZ=Asia/Kolkata 30 4 * * *`). Locally the schedule only
fires while the dev server is running, so trigger it manually instead:

**Functions** → `daily-news-summary` → **Invoke** → payload `{}`.

In production, Inngest Cloud calls the endpoint on schedule with no local process
required. Same code path either way.

If the Gemini call fails, the digest still sends — with raw headlines instead of an AI
summary. The AI is the last mile, not the product.

---

## Seeing the change detection work

A brand-new watchlist has no baseline, so every row reads "first view" and nothing can
be flagged as changed. To seed one:

```bash
node scripts/seed-snapshot.mjs AAPL 300
```

Reload `/watchlist`. AAPL now appears under **Needs attention** with the delta since
that price and an explanation of why it was flagged.

To see the resilience path, add a nonsense symbol to your watchlist. Its row renders
dimmed with a red `delisted` badge and a "consider removing it" message, while every
other row continues to work.

---

## Architecture

```
app/(root)/watchlist  ──▶  getWatchlistWithData()  ──┬─▶ MongoDB
                                                     │     ├── watchlists
                                                     │     ├── watchlistsnapshots
                                                     │     └── preferences
                                                     │
                                                     ├─▶ quoteCache (symbol-keyed, 15s)
                                                     │      └─▶ resilientFetch ──▶ Finnhub
                                                     │
                                                     └─▶ evaluateChange()  [pure, no I/O]
```

Next.js server actions rather than a separate REST layer — for this scope an extra HTTP
hop would be ceremony without benefit. The meaningful-change engine is deliberately
isolated from all I/O so the product's central judgement call is testable in isolation;
the test suite needs no mocking of any kind.

**Error contract.** Mutations return `{ success, error }` because the caller is a button
that must show a toast and roll back its optimistic update. Reads throw, because the
caller is a page and `error.tsx` already handles it. `searchStocks` is the one
documented exception — search is a secondary affordance inside a dialog, and taking down
the page because autocomplete failed would be worse than showing no results.

**Scaling.** At 10 users, comfortable. At 1,000, the symbol-keyed cache is what keeps
this viable — load scales with unique symbols, not user count. At 100,000, swap the
in-process cache for Redis (the interface is small on purpose) and pre-compute attention
scores on a schedule rather than per request.

---

## Where AI is and isn't used

**AI never decides what is meaningful.** That judgement is deterministic, explainable
and unit-tested. An LLM would be slower, non-reproducible, impossible to audit, and
would move the most important decision in the product into a black box.

AI is used in exactly one place: rewriting already-selected news headlines into plain
English for the optional daily digest. That runs in a background job, never on the
request path.

- **Input:** headlines already fetched and filtered by deterministic code.
- **Output:** a short HTML summary.
- **Hallucination control:** the model only restates content passed to it; it never
  selects what matters and never touches the attention score.
- **If it fails:** the digest still sends with the raw headlines.
- **Without AI entirely:** the entire watchlist — every signal, score and explanation —
  works with no Gemini key at all.

---

## Deliberate omissions

- **Market cap and P/E are not in the watchlist view.** They are static fundamentals
  that never answer "what changed since I last looked." They live on the detail page,
  one click away. A watchlist that shows everything shows nothing.
- **No real-time streaming.** Polling with an honest freshness label is more useful than
  a live feed you can't verify.
- **No charting library for the sparkline.** Pulling in ~90KB to render five points
  would be exactly the over-engineering the brief warns against. It's inline SVG.
- **No multi-list support.** The list is renameable but singular. Full multi-list
  support touches every query for modest product gain within the time available.
- **No AI in the change decision.** See above.

---

## Known limitations

Stated plainly rather than hidden:

- **Paid-tier data is absent by choice.** Intraday volume, historical candles,
  dividends, splits and institutional ownership all sit behind Finnhub's paid tier.
  Rather than ship code paths that 403, the engine is built entirely on free-tier
  signals — and where a field was missing, a better substitute was used. Intraday volume
  spikes are noisy; the 10-day versus 3-month average ratio detects *sustained* unusual
  interest, which is arguably the more meaningful signal.
- **News and earnings events are not scored.** Both are free-tier endpoints but cost one
  API call *per symbol*, which would take a ten-symbol watchlist from 30 calls to 60 per
  refresh and hit the rate limit on a single page load.
- **The sparkline approximates today's path** from open, high, low and last. It is not
  a tick-by-tick series, and the UI says so.
- **The quote cache is per-process.** It doesn't survive a restart and each serverless
  instance keeps its own copy. Redis is the production answer.
- **Volatility is a 3-month figure**, so a symbol whose regime recently changed is scored
  against its old behaviour. Symbols with no history fall back to a generic 1.5% baseline
  and are visibly marked `est. baseline`.
- **Market hours assume US equities.** Early closes aren't modelled and non-US listings
  are treated as US.
- **`npm audit` reports vulnerabilities**, mostly transitive dev dependencies and an AWS
  SES tree pulled in by an auth adapter this app doesn't use. The Better Auth advisories
  are in OAuth, OIDC and magic-link flows; this app uses email and password only.

---

## Project structure

```
app/
  (auth)/                 sign-in, sign-up
  (root)/
    page.tsx              dashboard (TradingView embeds)
    watchlist/            the main view — grouped, scored, explained
    stocks/[symbol]/      detail page with charts
    error.tsx             route-level failure boundary
  api/inngest/            background job endpoint

lib/market/
  meaningfulChange.ts     THE ENGINE — pure, no I/O, unit-tested
  meaningfulChange.test.ts
  quoteCache.ts           symbol-keyed cache with in-flight dedup
  fetchWithResilience.ts  timeouts, jittered backoff, typed errors
  marketSession.ts        clock-derived session state, no API call
  rowTypes.ts             shared row shape + presentation rules

lib/actions/              server actions (watchlist, finnhub, auth, preferences)
database/models/          watchlist, watchlistSnapshot, preferences
components/watchlist/     sparkline, why-it-matters dialog, mark-seen, sensitivity
scripts/                  seed-snapshot, test-email, test-db
```
