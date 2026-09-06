/**
 * Curated peer sets.
 *
 * Peer comparison is only meaningful between genuinely comparable companies —
 * comparing a bank to an airline tells you nothing. Presets encode that
 * judgement so a new user gets a working comparison without needing to know
 * which companies are peers.
 *
 * US-listed only: Finnhub's free tier doesn't cover NSE/BSE symbols, so an
 * Indian bank preset would produce empty rows.
 */

export interface PresetGroup {
    id: string;
    name: string;
    rationale: string;
    symbols: { symbol: string; company: string }[];
}

export const PRESET_GROUPS: PresetGroup[] = [
    {
        id: 'banks',
        name: 'Big Banks',
        rationale: 'Move together on rates and credit conditions.',
        symbols: [
            { symbol: 'JPM', company: 'JPMorgan Chase & Co' },
            { symbol: 'BAC', company: 'Bank of America Corp' },
            { symbol: 'WFC', company: 'Wells Fargo & Co' },
            { symbol: 'C', company: 'Citigroup Inc' },
        ],
    },
    {
        id: 'bigtech',
        name: 'Big Tech',
        rationale: 'Share exposure to ad spend, cloud demand and rates.',
        symbols: [
            { symbol: 'AAPL', company: 'Apple Inc' },
            { symbol: 'MSFT', company: 'Microsoft Corp' },
            { symbol: 'GOOGL', company: 'Alphabet Inc' },
            { symbol: 'AMZN', company: 'Amazon.com Inc' },
        ],
    },
    {
        id: 'semis',
        name: 'Semiconductors',
        rationale: 'One supply chain — a shock to one usually hits all.',
        symbols: [
            { symbol: 'NVDA', company: 'NVIDIA Corp' },
            { symbol: 'AMD', company: 'Advanced Micro Devices' },
            { symbol: 'INTC', company: 'Intel Corp' },
            { symbol: 'MU', company: 'Micron Technology' },
        ],
    },
    {
        id: 'airlines',
        name: 'US Airlines',
        rationale: 'Same fuel costs, same travel demand cycle.',
        symbols: [
            { symbol: 'DAL', company: 'Delta Air Lines' },
            { symbol: 'UAL', company: 'United Airlines Holdings' },
            { symbol: 'AAL', company: 'American Airlines Group' },
            { symbol: 'LUV', company: 'Southwest Airlines' },
        ],
    },
];