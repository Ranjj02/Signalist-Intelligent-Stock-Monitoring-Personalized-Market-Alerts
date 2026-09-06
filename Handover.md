# HANDOVER

## Project
Smart Market Watchlist (CODE 2026 hackathon). Next.js 16 App Router + MongoDB/
Mongoose + Better-Auth + Finnhub + TradingView embeds + Inngest/Gemini jobs.

**Core thesis:** a flat "flag anything over 2%" rule is wrong — 2% is a boring
day for a small-cap biotech and a crisis for a utility. We score every move
relative to that symbol's OWN daily volatility, and we show the reason.

## Implemented (Phase 1 complete)
- **Meaningful-change engine** (`lib/market/meaningfulChange.ts`) — pure,
  deterministic, no fetch/db/Date.now(). Five signals: volatility-relative move,
  since-last-seen drift, near 52w high, near 52w low, gap open. Each carries a
  weight and a human-readable reason. Score 0-100 -> quiet/notable/attention.
- **Volatility source:** Finnhub `3MonthADReturnStd`, annualized, converted to
  daily sigma via sqrt(252), clamped 0.3-15%. Comes from the
  `/stock/metric` call we ALREADY make and cache 30min -> zero extra API calls.
  Falls back to 1.5% flagged `confidence: 'low'` when unavailable.
- **Snapshot model** (`database/models/watchlistSnapshot.model.ts`) — records
  what the user last actually saw. Unique index on (userId, symbol).
- **markWatchlistAsSeen()** — explicit user action, NOT a render side effect.
  Client sends the price it rendered; server does not re-fetch. Idempotent
  bulkWrite upsert, `ordered: false`.
- **getWatchlistWithData()** rewritten — per-symbol try/catch (one dead symbol
  no longer kills the page), snapshot Map lookup, rows sorted by score desc.
- **UI** — watchlist grouped into Needs attention / Worth a look / Quiet, with
  "Since last check" delta column, "Why it matters" reasons + signal badges,
  per-row and bulk Mark-as-reviewed. Dead "Add Alert" button removed.
- **Fixes:** market cap was displayed 1,000,000x too small (Finnhub returns
  millions); duplicate-key 11000 race in addToWatchlist now returns a friendly
  message instead of throwing.

## Files changed
- NEW `lib/market/meaningfulChange.ts`
- NEW `lib/market/rowTypes.ts`
- NEW `database/models/watchlistSnapshot.model.ts`
- NEW `components/watchlist/MarkSeenButton.tsx`
- NEW `components/watchlist/MarkAllSeenButton.tsx`
- NEW `scripts/seed-snapshot.mjs`
- EDIT `lib/actions/finhub.actions.ts` (expose pc/o/volatility/52w; marketcap fix)
- EDIT `lib/actions/watchlist.actions.ts` (rewrite + markWatchlistAsSeen)
- REWRITE `components/WatchlistTable.tsx`
- EDIT `app/(root)/watchlist/page.tsx`

## How to verify
```bash
npx tsc --noEmit && npm run dev
node scripts/seed-snapshot.mjs AAPL 300   # seeds a fake old baseline
```
1. `/watchlist` — rows grouped, all say "first view" on a fresh DB.
2. After seeding, AAPL jumps to **Needs attention** with
   "+9.40% since you last reviewed it — roughly 6.3x a normal day."
3. Click ✓ on that row -> toast -> reload -> drops to Quiet, delta resets.
4. Add a junk symbol -> that row renders dimmed "last known", rest of table
   still works.

## Known issues (Phase 2 targets)
- `getStocksDetails()` still throws; `/stocks/[symbol]` has no try/catch and
  there is no `error.tsx` anywhere -> a Finnhub blip crashes that page.
- Watchlist fires N uncached Finnhub quote calls per render. No shared cache,
  no retry, no 429 backoff. Main rate-limit + scalability risk.
- No `AbortController` timeout in `fetchJSON` — a hung request hangs the page.
- No loading skeletons anywhere.
- Server actions have two inconsistent error contracts (throw vs {success,error}).
- README is still create-next-app boilerplate. No 100-word pitch. Both REQUIRED
  for submission.
- No tests. `evaluateChange` is pure and trivially testable — low-hanging.
- `.env` credentials should be rotated; ship `.env.example` instead.

## Next tasks (prioritized)
1. Phase 2: error.tsx/not-found.tsx + try/catch on stock detail page
2. Phase 2: short-TTL quote cache + retry/backoff + AbortController timeout
3. Phase 3: consistent error contract, remove dead code
4. Phase 6: unit tests for evaluateChange
5. Phase 7: README + 100-word pitch  <-- do NOT leave this to the last hour


---------------------------------------------------------------------------------------------------
# HANDOVER

## Project
Smart Market Watchlist (CODE 2026 hackathon). Next.js 16 App Router (Turbopack)
+ MongoDB/Mongoose + Better-Auth + Finnhub + TradingView embeds + Inngest/Gemini.

**Core thesis (defend this in the demo):** a flat "flag anything over 2%" rule is
wrong — 2% is a boring day for a small-cap biotech and a crisis for a utility.
We score every move relative to that symbol's OWN daily volatility, and we always
show the reason.

## Implemented

### Phase 1 — meaningful change (COMPLETE)
- `lib/market/meaningfulChange.ts` — pure deterministic engine. No fetch, no db,
  no Date.now(). Five signals: volatility-relative move, since-last-seen drift,
  near 52w high, near 52w low, gap open. Each carries a weight + human-readable
  reason. Score 0-100 -> quiet / notable / attention.
- Volatility source: Finnhub `3MonthADReturnStd` (annualized) / sqrt(252),
  clamped 0.3-15%. Comes from the `/stock/metric` call we ALREADY make and cache
  30min -> zero extra API calls. Falls back to 1.5% flagged `confidence: 'low'`.
- `database/models/watchlistSnapshot.model.ts` — what the user last actually saw.
  Unique index (userId, symbol).
- `markWatchlistAsSeen()` — EXPLICIT user action, not a render side effect. If
  rendering marked things seen, the delta would erase itself the moment it
  appeared and a background load on a 2nd device would wipe the diff on the 1st.
  Client sends the price it rendered; server does NOT re-fetch. Idempotent
  bulkWrite upsert, ordered:false.
- `getWatchlistWithData()` rewritten — per-symbol try/catch, snapshot Map lookup,
  rows sorted by score desc.
- UI grouped into Needs attention / Worth a look / Quiet, with "Since last check"
  delta, "Why it matters" reasons + signal badges, per-row and bulk mark-reviewed.
  Dead "Add Alert" button removed.

### Phase 2 — resilience (COMPLETE)
- `lib/market/fetchWithResilience.ts` — AbortController timeout (6s), 2 retries,
  exponential backoff WITH JITTER (unjittered retries from concurrent callers
  collide again). Typed `MarketDataError` with `kind` + `isRetryable`. Only
  retries 429/5xx/timeout/network — never 404/401, which would just burn quota.
- `lib/market/quoteCache.ts` — SYMBOL-keyed (not user-keyed) 15s TTL cache.
  Turns the scaling factor from (users x symbols) into (unique symbols).
  In-flight promise dedup so concurrent cold misses share one upstream call.
  Serves last-good value up to 10min when upstream is down.
  KNOWN SCOPE LIMIT: per-process memory, doesn't survive restart, each
  serverless instance has its own copy. Redis is the prod answer; interface is
  deliberately small enough to swap.
- `app/(root)/error.tsx`, `app/(root)/stocks/[symbol]/not-found.tsx`,
  loading.tsx skeletons for watchlist + stock detail.
- Typed errors preserved end to end: an invalid symbol is `not_found` (permanent,
  render 404, don't log as incident); a rate limit is transient (retry, show
  "last known"). Watchlist distinguishes `delisted` from `unavailable` and gives
  different advice for each.

### Fixes
- Market cap was displayed 1,000,000x too small (Finnhub returns millions).
- Duplicate-key 11000 race in addToWatchlist now returns a friendly message.
- React key warnings on grouped rows and signal badges.

## Files changed
NEW: lib/market/{meaningfulChange,rowTypes,fetchWithResilience,quoteCache}.ts
NEW: database/models/watchlistSnapshot.model.ts
NEW: components/watchlist/{MarkSeenButton,MarkAllSeenButton}.tsx
NEW: app/(root)/error.tsx, app/(root)/stocks/[symbol]/not-found.tsx
NEW: app/(root)/watchlist/loading.tsx, app/(root)/stocks/[symbol]/loading.tsx
NEW: scripts/seed-snapshot.mjs
EDIT: lib/actions/finhub.actions.ts, lib/actions/watchlist.actions.ts
EDIT: components/WatchlistTable.tsx, app/(root)/watchlist/page.tsx
EDIT: app/(root)/stocks/[symbol]/page.tsx

## How to verify
```bash
npx tsc --noEmit && npm run dev
node scripts/seed-snapshot.mjs AAPL 300
```
1. `/watchlist` -> grouped rows; all "first view" on a fresh DB.
2. After seeding, AAPL jumps to **Needs attention**:
   "+9.40% since you last reviewed it — roughly 6.3x a normal day."
3. Click the row's checkmark -> toast -> reload -> drops to Quiet, delta resets.
4. `/stocks/NOTAREALTICKER` -> clean "Symbol not found", no console error.
5. Add NOTAREALTICKER to watchlist -> red "delisted" badge, other rows fine.

## Known issues / not done
- **README is still create-next-app boilerplate. No 100-word pitch.**
  BOTH ARE REQUIRED SUBMISSION ARTIFACTS. Highest remaining risk.
- No tests at all. `evaluateChange` is pure and trivially testable.
- Server actions still mix two error contracts (throw vs {success,error}).
- Dead commented-out block at top of app/(root)/watchlist/page.tsx.
- `(r as any).__exchange` hack in searchStocks.
- No pagination/virtualization for large watchlists.
- `.env` credentials should be rotated; ship `.env.example`.
- Market-hours / holiday awareness not implemented (documented as known limit).

## Next tasks (prioritized)
1. README + .env.example + 100-word pitch   <-- DO FIRST, hard requirement
2. Unit tests for evaluateChange (pure fn, fast win for Code Quality score)
3. Cleanup pass: dead code, any-casts, consistent error contract
4. Demo rehearsal + screenshots of the two money-shots (seeded delta, delisted row)

## Estimated judge score
Engineering 7/10 | Interpretation 8/10 | Resilience 7/10 | Code Quality 7/10 |
Originality 7/10  => ~36/50 (was 19/50 at start)