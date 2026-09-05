
import type { Signal, NearMiss, Sensitivity } from './meaningfulChange';
/**
 * The shape getWatchlistWithData() returns. Shared by the server action and the
 * table so the two can't silently drift apart.
 */
export type WatchlistRow = {
    symbol: string;
    company: string;
    currentPrice: number | null;
    priceFormatted: string;
    changeFormatted: string;
    changePercent: number | null;
    marketCap: string;
    peRatio: string;

    dataStatus: 'live' | 'unavailable' | 'delisted';
    fetchedAt: number | null;
    freshnessLabel: string | null;

    lastSeenAt: string | null;
    isNew: boolean;

    score: number;
    level: AttentionLevel;
    headline: string;
    signals: Signal[];
    sinceLastSeenPct: number | null;
    moveInSigmas: number | null;
    sigmaDailyPct: number | null;
    confidence: 'high' | 'low';
    sparkline: number[];
    nearMisses: NearMiss[];
    volumeRatio: number | null;
    pctFrom52WHigh: number | null;
    pctFrom52WLow: number | null;
    openPrice: number | null;
    previousClose: number | null;
    week52High: number | null;
    week52Low: number | null;
    sensitivity: Sensitivity;
};

export type AttentionLevel = 'quiet' | 'notable' | 'attention';
export type { Sensitivity };

/** Render order. Highest attention first — the ordering IS the recommendation. */
export const LEVEL_ORDER: readonly AttentionLevel[] = ['attention', 'notable', 'quiet'];

type LevelMeta = {
    title: string;
    blurb: string;
    dot: string;
    text: string;
    border: string;
};

export const LEVEL_META: Record<AttentionLevel, LevelMeta> = {
    attention: {
        title: 'Needs attention',
        blurb: 'Moved well beyond what is normal for these symbols.',
        dot: 'bg-amber-400',
        text: 'text-amber-300',
        border: 'border-amber-500/30',
    },
    notable: {
        title: 'Worth a look',
        blurb: 'Above their usual daily range, but not dramatic.',
        dot: 'bg-sky-400',
        text: 'text-sky-300',
        border: 'border-sky-500/30',
    },
    quiet: {
        title: 'Quiet',
        blurb: 'Behaving normally. Nothing here needs you today.',
        dot: 'bg-gray-600',
        text: 'text-gray-500',
        border: 'border-gray-700/50',
    },
};

/**
 * Deterministic absolute timestamp, NOT "3 hours ago".
 *
 * Relative times depend on Date.now(), which differs between the server render
 * and the client hydration and produces React hydration mismatches. Fixed
 * locale + fixed timezone renders identically on both.
 */
export function formatSeenAt(iso: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
    });
}

export function formatSignedPct(pct: number | null | undefined): string {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return '—';
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
}