/**
 * MEANINGFUL-CHANGE ENGINE
 * ------------------------
 * Single source of truth for "does this deserve the user's attention?"
 *
 * Design decisions (defend these):
 *  1. Moves are scored RELATIVE to each symbol's own daily volatility, not
 *     against a flat percentage. 2% means different things for different stocks.
 *  2. Volatility comes from Finnhub's `3MonthADReturnStd` metric, which we
 *     already fetch and cache for 30 min in getStocksDetails() -> zero extra
 *     API calls, zero extra rate-limit cost.
 *  3. This module is PURE. No fetch, no db, no Date.now(). Everything it needs
 *     is passed in. That makes it unit-testable and keeps the judgement call in
 *     exactly one auditable place.
 *  4. Every flag carries a human-readable reason. Nothing is a black box.
 */

/** Trading days per year — converts annualized volatility to a daily figure. */
const TRADING_DAYS_PER_YEAR = 252;

/** Used when Finnhub has no volatility data for a symbol. Marked low-confidence. */
const FALLBACK_DAILY_SIGMA_PCT = 1.5;

/** Guard rails: stops absurd API values producing absurd z-scores. */
const MIN_DAILY_SIGMA_PCT = 0.3;
const MAX_DAILY_SIGMA_PCT = 15;

/** How many sigmas before we care. */
const NOTABLE_SIGMAS = 1.5;
const ATTENTION_SIGMAS = 2.5;

/** How close to a 52-week extreme counts as "at" it. */
const WEEK52_PROXIMITY_PCT = 2;

export type SignalCode =
    | 'VOL_RELATIVE_MOVE'
    | 'SINCE_LAST_SEEN'
    | 'NEAR_52W_HIGH'
    | 'NEAR_52W_LOW'
    | 'GAP_OPEN';

export interface Signal {
    code: SignalCode;
    label: string;   // short badge text
    detail: string;  // full explanation shown in the UI
    weight: number;  // contribution to the 0-100 score
}

export interface ChangeInputs {
    symbol: string;
    currentPrice: number | null;
    previousClose: number | null;
    openPrice: number | null;
    changePercent: number | null;
    /** Finnhub metric "3MonthADReturnStd" — annualized, in percent. */
    annualizedVolatilityPct: number | null;
    week52High: number | null;
    week52Low: number | null;
    /** From the user's last-seen snapshot. null on a first-ever view. */
    lastSeenPrice: number | null;
    lastSeenAt: Date | null;
}

export interface ChangeVerdict {
    score: number;
    level: 'quiet' | 'notable' | 'attention';
    signals: Signal[];
    sigmaDailyPct: number | null;
    moveInSigmas: number | null;
    sinceLastSeenPct: number | null;
    headline: string;
    /** 'low' when we fell back to a generic volatility assumption. */
    confidence: 'high' | 'low';
}

const isNum = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v);

const clamp = (v: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v));

/**
 * Converts Finnhub's annualized volatility into a daily sigma.
 * Returns null when unavailable so the caller can flag low confidence.
 */
export function dailySigmaPct(annualizedVolatilityPct: number | null): number | null {
    if (!isNum(annualizedVolatilityPct) || annualizedVolatilityPct <= 0) return null;
    const daily = annualizedVolatilityPct / Math.sqrt(TRADING_DAYS_PER_YEAR);
    return clamp(daily, MIN_DAILY_SIGMA_PCT, MAX_DAILY_SIGMA_PCT);
}

export function evaluateChange(input: ChangeInputs): ChangeVerdict {
    const signals: Signal[] = [];

    const resolvedSigma = dailySigmaPct(input.annualizedVolatilityPct);
    const sigma = resolvedSigma ?? FALLBACK_DAILY_SIGMA_PCT;
    const confidence: 'high' | 'low' = resolvedSigma ? 'high' : 'low';

    // --- Signal 1: today's move, measured in that symbol's own sigmas ----------
    let moveInSigmas: number | null = null;
    if (isNum(input.changePercent)) {
        moveInSigmas = Math.abs(input.changePercent) / sigma;
        const dir = input.changePercent >= 0 ? 'up' : 'down';
        const mult = moveInSigmas.toFixed(1);

        if (moveInSigmas >= ATTENTION_SIGMAS) {
            signals.push({
                code: 'VOL_RELATIVE_MOVE',
                label: `${mult}x normal`,
                detail: `Moved ${dir} ${Math.abs(input.changePercent).toFixed(2)}% — about ${mult}x its typical daily move of ${sigma.toFixed(2)}%.`,
                weight: 50,
            });
        } else if (moveInSigmas >= NOTABLE_SIGMAS) {
            signals.push({
                code: 'VOL_RELATIVE_MOVE',
                label: `${mult}x normal`,
                detail: `Moved ${dir} ${Math.abs(input.changePercent).toFixed(2)}%, above its usual ${sigma.toFixed(2)}% daily range.`,
                weight: 25,
            });
        }
    }

    // --- Signal 2: drift since the user last actually looked ------------------
    let sinceLastSeenPct: number | null = null;
    if (isNum(input.lastSeenPrice) && input.lastSeenPrice > 0 && isNum(input.currentPrice)) {
        sinceLastSeenPct =
            ((input.currentPrice - input.lastSeenPrice) / input.lastSeenPrice) * 100;

        const sinceSigmas = Math.abs(sinceLastSeenPct) / sigma;
        if (sinceSigmas >= ATTENTION_SIGMAS) {
            const dir = sinceLastSeenPct >= 0 ? '+' : '';
            signals.push({
                code: 'SINCE_LAST_SEEN',
                label: `${dir}${sinceLastSeenPct.toFixed(2)}% since last check`,
                detail: `Has moved ${dir}${sinceLastSeenPct.toFixed(2)}% since you last reviewed it — roughly ${sinceSigmas.toFixed(1)}x a normal day.`,
                weight: 35,
            });
        }
    }

    // --- Signal 3 & 4: sitting at a 52-week extreme ---------------------------
    if (isNum(input.currentPrice) && isNum(input.week52High) && input.week52High > 0) {
        const pctBelowHigh =
            ((input.week52High - input.currentPrice) / input.week52High) * 100;
        if (pctBelowHigh >= 0 && pctBelowHigh <= WEEK52_PROXIMITY_PCT) {
            signals.push({
                code: 'NEAR_52W_HIGH',
                label: '52-week high',
                detail: `Trading within ${pctBelowHigh.toFixed(1)}% of its 52-week high.`,
                weight: 20,
            });
        }
    }

    if (isNum(input.currentPrice) && isNum(input.week52Low) && input.week52Low > 0) {
        const pctAboveLow =
            ((input.currentPrice - input.week52Low) / input.week52Low) * 100;
        if (pctAboveLow >= 0 && pctAboveLow <= WEEK52_PROXIMITY_PCT) {
            signals.push({
                code: 'NEAR_52W_LOW',
                label: '52-week low',
                detail: `Trading within ${pctAboveLow.toFixed(1)}% of its 52-week low.`,
                weight: 20,
            });
        }
    }

    // --- Signal 5: opened away from where it closed (overnight news) ----------
    if (isNum(input.openPrice) && isNum(input.previousClose) && input.previousClose > 0) {
        const gapPct =
            ((input.openPrice - input.previousClose) / input.previousClose) * 100;
        if (Math.abs(gapPct) >= sigma) {
            const dir = gapPct >= 0 ? 'up' : 'down';
            signals.push({
                code: 'GAP_OPEN',
                label: `Gapped ${dir}`,
                detail: `Opened ${Math.abs(gapPct).toFixed(2)}% ${dir} from the previous close — usually means overnight news.`,
                weight: 15,
            });
        }
    }

    // --- Score & level --------------------------------------------------------
    const score = clamp(
        signals.reduce((sum, s) => sum + s.weight, 0),
        0,
        100
    );

    const level: ChangeVerdict['level'] =
        score >= 50 ? 'attention' : score >= 20 ? 'notable' : 'quiet';

    const headline =
        signals.length === 0
            ? 'Nothing unusual'
            : [...signals].sort((a, b) => b.weight - a.weight)[0].detail;

    return {
        score,
        level,
        signals,
        sigmaDailyPct: sigma,
        moveInSigmas,
        sinceLastSeenPct,
        headline,
        confidence,
    };
}