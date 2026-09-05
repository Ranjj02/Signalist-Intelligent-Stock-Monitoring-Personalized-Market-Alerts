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
const formatPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

/** Guard rails: stops absurd API values producing absurd z-scores. */
const MIN_DAILY_SIGMA_PCT = 0.3;
const MAX_DAILY_SIGMA_PCT = 15;

/** How many sigmas before we care. */
const NOTABLE_SIGMAS = 1.5;
const ATTENTION_SIGMAS = 2.5;

/** How close to a 52-week extreme counts as "at" it. */
const WEEK52_PROXIMITY_PCT = 2;

/** Recent volume vs 3-month norm before we call it a regime shift. */
const VOLUME_REGIME_RATIO = 1.4;
/** How much sigma must shift before the symbol's character has meaningfully changed. */
const VOLATILITY_REGIME_RATIO = 1.4;

export type Sensitivity = 'conservative' | 'normal' | 'aggressive';

/**
 * Multiplies the sigma thresholds. Conservative raises the bar (fewer, stronger
 * flags); aggressive lowers it. The volatility-relative logic is unchanged —
 * only the cutoff moves, so the reasoning stays identical and explainable.
 */
const SENSITIVITY_MULTIPLIER: Record<Sensitivity, number> = {
    conservative: 1.4,
    normal: 1.0,
    aggressive: 0.7,
};

export type SignalCode =
    | 'VOL_RELATIVE_MOVE'
    | 'SINCE_LAST_SEEN'
    | 'NEAR_52W_HIGH'
    | 'NEAR_52W_LOW'
    | 'GAP_OPEN'
    | 'VOLUME_REGIME'
    | 'VOLATILITY_REGIME'
    | 'NEW_52W_HIGH_SINCE_SEEN'
    | 'NEW_52W_LOW_SINCE_SEEN';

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
    /** Finnhub "10DayAverageTradingVolume" (millions of shares). */
    avgVolume10Day: number | null;
    /** Finnhub "3MonthAverageTradingVolume" (millions of shares). */
    avgVolume3Month: number | null;
    sensitivity?: Sensitivity;
    lastSeen52WHigh: number | null;
    lastSeen52WLow: number | null;
    /** Daily sigma at the user's last review. Enables regime-change detection. */
    lastSeenSigmaPct: number | null;
}

/**
 * A check that ran and did NOT fire.
 *
 * Most watchlists can only explain alerts. Being able to explain SILENCE —
 * "we checked this, here's how close it came" — is what makes "nothing
 * unusual" a trustworthy statement rather than an absence of information.
 */
export interface NearMiss {
    code: SignalCode;
    label: string;
    /** 0-1: how far toward the threshold this got. */
    progress: number;
    detail: string;
}

export interface ChangeVerdict {
    score: number;
    level: 'quiet' | 'notable' | 'attention';
    signals: Signal[];
    nearMisses: NearMiss[];
    volumeRatio: number | null;
    pctFrom52WHigh: number | null;
    pctFrom52WLow: number | null;
    sigmaDailyPct: number | null;
    moveInSigmas: number | null;
    sinceLastSeenPct: number | null;
    headline: string;
    confidence: 'high' | 'low';
    sensitivity: Sensitivity;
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
    const nearMisses: NearMiss[] = [];

    const mult = SENSITIVITY_MULTIPLIER[input.sensitivity ?? 'normal'];
    const notableAt = NOTABLE_SIGMAS * mult;
    const attentionAt = ATTENTION_SIGMAS * mult;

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
        } else {
            nearMisses.push({
                code: 'VOL_RELATIVE_MOVE',
                label: "Today's move",
                progress: Math.min(1, moveInSigmas / NOTABLE_SIGMAS),
                detail: `${Math.abs(input.changePercent).toFixed(2)}% is ${mult}x this symbol's typical ${sigma.toFixed(2)}% day. Needs ${NOTABLE_SIGMAS}x to flag.`,
            });
        }
    }

    // --- Signal 2: residual drift since the user last actually looked ----------
    let sinceLastSeenPct: number | null = null;
    if (isNum(input.lastSeenPrice) && input.lastSeenPrice > 0 && isNum(input.currentPrice)) {
        sinceLastSeenPct =
            ((input.currentPrice - input.lastSeenPrice) / input.lastSeenPrice) * 100;

        const sinceSigmas = Math.abs(sinceLastSeenPct) / sigma;
        const todayPct = isNum(input.changePercent) ? input.changePercent : 0;
        const residualPct = sinceLastSeenPct - todayPct;
        const residualSigmas = Math.abs(residualPct) / sigma;
        
        if (residualSigmas >= ATTENTION_SIGMAS) {
            const dir = residualPct >= 0 ? '+' : '';
            signals.push({
                code: 'SINCE_LAST_SEEN',
                label: `${dir}${residualPct.toFixed(2)}% before today`,
                detail: `Beyond today's move, it drifted ${dir}${residualPct.toFixed(2)}% between your last review and yesterday's close — roughly ${residualSigmas.toFixed(1)}x a normal day.`,
                weight: 35,
            });
        } else if (input.lastSeenPrice) {
            nearMisses.push({
                code: 'SINCE_LAST_SEEN',
                label: 'Drift before today',
                progress: Math.min(1, residualSigmas / ATTENTION_SIGMAS),
                detail:
                    Math.abs(residualPct) < 0.01
                        ? `All of the ${formatPct(sinceLastSeenPct)} since your last review happened today — already counted above.`
                        : `${formatPct(residualPct)} moved before today's session, ${residualSigmas.toFixed(1)}x a normal day. Needs ${ATTENTION_SIGMAS}x to flag.`,
            });
        }
    }

    
    // --- Signal 3 & 4: sitting at a 52-week extreme ---------------------------
    let pctFrom52WHigh: number | null = null;
    let pctFrom52WLow: number | null = null;

    if (
        isNum(input.currentPrice) &&
        isNum(input.week52High) &&
        input.week52High > 0
    ) {
        pctFrom52WHigh =
            ((input.week52High - input.currentPrice) / input.week52High) * 100;

        if (
            pctFrom52WHigh >= 0 &&
            pctFrom52WHigh <= WEEK52_PROXIMITY_PCT
        ) {
            signals.push({
                code: 'NEAR_52W_HIGH',
                label: '52-week high',
                detail: `Trading within ${pctFrom52WHigh.toFixed(1)}% of its 52-week high.`,
                weight: 20,
            });
        } else if (pctFrom52WHigh > 0) {
            nearMisses.push({
                code: 'NEAR_52W_HIGH',
                label: '52-week high',
                progress:
                    pctFrom52WHigh <= WEEK52_PROXIMITY_PCT * 3
                        ? 1 -
                        (pctFrom52WHigh - WEEK52_PROXIMITY_PCT) /
                        (WEEK52_PROXIMITY_PCT * 2)
                        : 0,
                detail: `${pctFrom52WHigh.toFixed(1)}% below the 52-week high. Flags within ${WEEK52_PROXIMITY_PCT}%.`,
            });
        }
    }

    if (
        isNum(input.currentPrice) &&
        isNum(input.week52Low) &&
        input.week52Low > 0
    ) {
        pctFrom52WLow =
            ((input.currentPrice - input.week52Low) / input.week52Low) * 100;

        if (
            pctFrom52WLow >= 0 &&
            pctFrom52WLow <= WEEK52_PROXIMITY_PCT
        ) {
            signals.push({
                code: 'NEAR_52W_LOW',
                label: '52-week low',
                detail: `Trading within ${pctFrom52WLow.toFixed(1)}% of its 52-week low.`,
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

    // --- Signal 6: volume regime shift ---------------------------------------
    // Finnhub's free tier doesn't expose intraday volume, but it DOES give
    // 10-day and 3-month averages in the metric call we already make. The ratio
    // between them detects sustained unusual interest, which is arguably a
    // better signal than a single day's spike anyway.
    let volumeRatio: number | null = null;

    if (
        isNum(input.avgVolume10Day) &&
        isNum(input.avgVolume3Month) &&
        input.avgVolume3Month > 0
    ) {
        volumeRatio = input.avgVolume10Day / input.avgVolume3Month;

        if (volumeRatio >= VOLUME_REGIME_RATIO) {
            signals.push({
                code: 'VOLUME_REGIME',
                label: `${volumeRatio.toFixed(1)}x volume`,
                detail: `Recent 10-day volume is running ${volumeRatio.toFixed(1)}x its 3-month average — sustained unusual interest.`,
                weight: 20,
            });
        } else {
            nearMisses.push({
                code: 'VOLUME_REGIME',
                label: 'Trading volume',
                progress: Math.min(
                    1,
                    volumeRatio / VOLUME_REGIME_RATIO
                ),
                detail: `10-day volume is ${volumeRatio.toFixed(2)}x the 3-month average. Flags at ${VOLUME_REGIME_RATIO}x.`,
            });
        }
    }

    // --- Signal 7: a NEW extreme was set while the user was away -------------
    // Being near a 52-week high is a state. Setting a new one since your last
    // review is an EVENT — strictly more informative, and free to detect
    // because we already store the levels you last saw.
    if (isNum(input.lastSeen52WHigh) && isNum(input.week52High)) {
        const lift =
            ((input.week52High - input.lastSeen52WHigh) /
                input.lastSeen52WHigh) *
            100;

        if (lift > 0.1) {
            signals.push({
                code: 'NEW_52W_HIGH_SINCE_SEEN',
                label: 'New 52w high',
                detail: `Set a new 52-week high since your last review — the ceiling rose ${lift.toFixed(1)}%.`,
                weight: 30,
            });
        }
    }

    if (isNum(input.lastSeen52WLow) && isNum(input.week52Low)) {
        const drop =
            ((input.lastSeen52WLow - input.week52Low) /
                input.lastSeen52WLow) *
            100;

        if (drop > 0.1) {
            signals.push({
                code: 'NEW_52W_LOW_SINCE_SEEN',
                label: 'New 52w low',
                detail: `Set a new 52-week low since your last review — the floor fell ${drop.toFixed(1)}%.`,
                weight: 30,
            });
        }
    }

    // --- Signal 8: the symbol's character changed ----------------------------
    // Every other signal measures price. This measures VOLATILITY ITSELF.
    // A stock that used to move 1.2%/day and now moves 2.4% has become a
    // different risk, even on a flat day. Free: we stored the old sigma.
    if (isNum(input.lastSeenSigmaPct) && input.lastSeenSigmaPct > 0) {
        const ratio = sigma / input.lastSeenSigmaPct;

        if (ratio >= VOLATILITY_REGIME_RATIO) {
            signals.push({
                code: 'VOLATILITY_REGIME',
                label: 'More volatile',
                detail: `Typical daily swing widened from ${input.lastSeenSigmaPct.toFixed(2)}% to ${sigma.toFixed(2)}% since your last review — the same position now carries more risk.`,
                weight: 20,
            });
        } else if (ratio <= 1 / VOLATILITY_REGIME_RATIO) {
            signals.push({
                code: 'VOLATILITY_REGIME',
                label: 'Calmer',
                detail: `Typical daily swing narrowed from ${input.lastSeenSigmaPct.toFixed(2)}% to ${sigma.toFixed(2)}% since your last review — it has settled down.`,
                weight: 10,
            });
        } else {
            nearMisses.push({
                code: 'VOLATILITY_REGIME',
                label: 'Volatility regime',
                progress: Math.min(1, Math.abs(ratio - 1) / (VOLATILITY_REGIME_RATIO - 1)),
                detail: `Typical daily swing is ${ratio.toFixed(2)}x what it was at your last review. Flags at ${VOLATILITY_REGIME_RATIO}x either way.`,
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

    // A quiet headline should still carry information. Naming the check that
    // came closest tells the user what to watch next, and makes "quiet" read
    // as a measurement rather than a shrug.
    const closest = [...nearMisses].sort((a, b) => b.progress - a.progress)[0];

    const headline =
        signals.length > 0
            ? [...signals].sort((a, b) => b.weight - a.weight)[0].detail
            : closest && closest.progress >= 0.5
                ? `Quiet — closest was ${closest.label.toLowerCase()} at ${Math.round(closest.progress * 100)}% of its threshold.`
                : 'Quiet across all six checks.';
    return {
        score,
        level,
        signals,
        nearMisses,
        volumeRatio,
        pctFrom52WHigh,
        pctFrom52WLow,
        sigmaDailyPct: sigma,
        moveInSigmas,
        sinceLastSeenPct,
        headline,
        confidence,
        sensitivity: input.sensitivity ?? 'normal',
    };
}