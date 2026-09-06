/**
 * PEER-RELATIVE ANALYSIS
 * ----------------------
 * Answers a question a flat watchlist cannot: did this stock move, or did its
 * whole sector move?
 *
 * A bank down 3% on a day its peers are down 3% has done nothing unusual — that
 * is rates or policy, not the company. The same bank down 3% while peers are
 * flat is company-specific, and that is the one worth opening.
 *
 * We use the MEDIAN peer move, not the mean: one outlier in a small group would
 * drag a mean far enough to mislabel every other member.
 */

export interface PeerMember {
    symbol: string;
    company: string;
    changePercent: number | null;
    sigmaDailyPct: number | null;
    priceFormatted: string;
    score: number;
    dataStatus: 'live' | 'unavailable' | 'delisted';
}

export type Divergence = 'outperforming' | 'inline' | 'underperforming' | 'unknown';

export interface PeerVerdict extends PeerMember {
    /** This stock's move minus the group median. */
    relativePct: number | null;
    /** Relative move expressed in the stock's own sigmas. */
    relativeSigmas: number | null;
    divergence: Divergence;
    explanation: string;
}

export interface GroupAnalysis {
    medianMovePct: number | null;
    members: PeerVerdict[];
    headline: string;
}

/** Divergence beyond this many sigmas is company-specific, not sector drift. */
const DIVERGENCE_SIGMAS = 1.0;

const median = (nums: number[]): number | null => {
    if (nums.length === 0) return null;
    const s = [...nums].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

export function analyseGroup(members: PeerMember[]): GroupAnalysis {
    const moves = members
        .filter((m) => m.dataStatus === 'live' && typeof m.changePercent === 'number')
        .map((m) => m.changePercent as number);

    const medianMovePct = median(moves);

    const analysed: PeerVerdict[] = members.map((m) => {
        if (
            medianMovePct === null ||
            typeof m.changePercent !== 'number' ||
            m.dataStatus !== 'live'
        ) {
            return {
                ...m,
                relativePct: null,
                relativeSigmas: null,
                divergence: 'unknown' as const,
                explanation: 'Not enough live data to compare against peers.',
            };
        }

        const relativePct = m.changePercent - medianMovePct;
        const sigma = m.sigmaDailyPct && m.sigmaDailyPct > 0 ? m.sigmaDailyPct : 1.5;
        const relativeSigmas = relativePct / sigma;

        let divergence: Divergence = 'inline';
        if (relativeSigmas >= DIVERGENCE_SIGMAS) divergence = 'outperforming';
        else if (relativeSigmas <= -DIVERGENCE_SIGMAS) divergence = 'underperforming';

        const explanation =
            divergence === 'inline'
                ? `Moved ${fmt(m.changePercent)} against a group median of ${fmt(medianMovePct)} — tracking its peers. Likely sector-wide, not company-specific.`
                : `Moved ${fmt(m.changePercent)} while the group median was ${fmt(medianMovePct)} — ${fmt(relativePct)} versus peers, about ${Math.abs(relativeSigmas).toFixed(1)}x its normal daily range. That gap is company-specific.`;

        return { ...m, relativePct, relativeSigmas, divergence, explanation };
    });

    // Loudest story first: the biggest divergence, not the biggest move.
    analysed.sort(
        (a, b) => Math.abs(b.relativeSigmas ?? 0) - Math.abs(a.relativeSigmas ?? 0)
    );

    const top = analysed[0];
    const headline =
        medianMovePct === null
            ? 'No live data for this group yet.'
            : top && top.divergence !== 'inline' && top.divergence !== 'unknown'
                ? `Group median ${fmt(medianMovePct)}. ${top.symbol} is the outlier at ${fmt(top.relativePct ?? 0)} versus peers.`
                : `Group median ${fmt(medianMovePct)}. Everything is moving together — this looks sector-wide.`;

    return { medianMovePct, members: analysed, headline };
}