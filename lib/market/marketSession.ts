/**
 * US equity session state from the clock alone — no API call.
 *
 * WHY THIS MATTERS: on a Saturday, Finnhub still returns Friday's close with a
 * non-zero `dp`. Rendering that as "today's change" implies live data. Knowing
 * the session lets us label it honestly.
 *
 * SCOPE: NYSE/NASDAQ regular hours (13:30–20:00 UTC), fixed 2026 holiday list.
 * Early closes are not modelled. Non-US listings are treated as US — a stated
 * limitation, not an oversight.
 */

export type SessionState = 'open' | 'pre' | 'post' | 'closed' | 'holiday' | 'weekend';

/** 2026 NYSE full-day closures. Hardcoded deliberately: a holiday API would be
 *  another dependency to fail, for data that changes once a year. */
const HOLIDAYS_2026 = new Set([
    '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
    '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
]);

const OPEN_MINUTES = 13 * 60 + 30;  // 13:30 UTC
const CLOSE_MINUTES = 20 * 60;      // 20:00 UTC
const PRE_MINUTES = 9 * 60;         // 09:00 UTC
const POST_MINUTES = 24 * 60;       // 00:00 UTC

export interface MarketStatus {
    state: SessionState;
    label: string;
    /** True when displayed prices are not from a live session. */
    isStale: boolean;
}

export function getMarketStatus(now: Date = new Date()): MarketStatus {
    const day = now.getUTCDay();
    const dateKey = now.toISOString().slice(0, 10);
    const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();

    if (day === 0 || day === 6) {
        return {
            state: 'weekend',
            label: 'Markets closed for the weekend — showing Friday\'s close',
            isStale: true,
        };
    }

    if (HOLIDAYS_2026.has(dateKey)) {
        return {
            state: 'holiday',
            label: 'Markets closed for a holiday — showing the last session\'s close',
            isStale: true,
        };
    }

    if (minutes >= OPEN_MINUTES && minutes < CLOSE_MINUTES) {
        return { state: 'open', label: 'Markets open', isStale: false };
    }

    if (minutes >= PRE_MINUTES && minutes < OPEN_MINUTES) {
        return {
            state: 'pre',
            label: 'Pre-market — prices are from the previous close',
            isStale: true,
        };
    }

    if (minutes >= CLOSE_MINUTES && minutes < POST_MINUTES) {
        return {
            state: 'post',
            label: 'After hours — showing today\'s closing prices',
            isStale: true,
        };
    }

    return {
        state: 'closed',
        label: 'Markets closed — showing the last session\'s close',
        isStale: true,
    };
}