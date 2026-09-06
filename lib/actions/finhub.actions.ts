'use server';
import {
    getDateRange,
    validateArticle,
    formatArticle,
    formatPrice,
    formatChangePercent,
    formatMarketCapValue,
} from '@/lib/utils';
import { POPULAR_STOCK_SYMBOLS } from '@/lib/constants';
import { cache } from 'react';
import { auth } from '../better-auth/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getWatchlistSymbolsByEmail } from './watchlist.actions';
import { resilientFetchJSON, MarketDataError } from '@/lib/market/fetchWithResilience';
import { getCached, type Freshness } from '@/lib/market/quoteCache';
import { mapWithConcurrency } from '@/lib/market/mapWithConcurrency';
const FINNHUB_BASE_URL = 'https://finnhub.io/api/v1';
const NEXT_PUBLIC_FINNHUB_API_KEY = process.env.NEXT_PUBLIC_FINNHUB_API_KEY ?? '';

// async function fetchJSON<T>(url: string, revalidateSeconds?: number): Promise<T> {
//     const options: RequestInit & { next?: { revalidate?: number } } = revalidateSeconds
//         ? { cache: 'force-cache', next: { revalidate: revalidateSeconds } }
//         : { cache: 'no-store' };

//     const res = await fetch(url, options);
//     if (!res.ok) {
//         const text = await res.text().catch(() => '');
//         throw new Error(`Fetch failed ${res.status}: ${text}`);
//     }
//     return (await res.json()) as T;
// }

async function fetchJSON<T>(url: string, revalidateSeconds?: number): Promise<T> {
    return resilientFetchJSON<T>(url, {
        revalidateSeconds,
        // Cached endpoints (profile, metrics) are fetched once an hour, so a
        // slow response is worth waiting for. Only the uncached quote path
        // needs the tight 6s budget.
        timeoutMs: revalidateSeconds ? 12_000 : 6_000,
        label: 'finnhub',
    });
}

export { fetchJSON };

export async function getNews(symbols?: string[]): Promise<MarketNewsArticle[]> {
    try {
        const range = getDateRange(5);
        const token = process.env.FINNHUB_API_KEY ?? NEXT_PUBLIC_FINNHUB_API_KEY;
        if (!token) {
            throw new Error('FINNHUB API key is not configured');
        }
        const cleanSymbols = (symbols || [])
            .map((s) => s?.trim().toUpperCase())
            .filter((s): s is string => Boolean(s));

        const maxArticles = 6;

        // If we have symbols, try to fetch company news per symbol and round-robin select
        if (cleanSymbols.length > 0) {
            const perSymbolArticles: Record<string, RawNewsArticle[]> = {};

            await Promise.all(
                cleanSymbols.map(async (sym) => {
                    try {
                        const url = `${FINNHUB_BASE_URL}/company-news?symbol=${encodeURIComponent(sym)}&from=${range.from}&to=${range.to}&token=${token}`;
                        const articles = await fetchJSON<RawNewsArticle[]>(url, 300);
                        perSymbolArticles[sym] = (articles || []).filter(validateArticle);
                    } catch (e) {
                        console.error('Error fetching company news for', sym, e);
                        perSymbolArticles[sym] = [];
                    }
                })
            );

            const collected: MarketNewsArticle[] = [];
            // Round-robin up to 6 picks
            for (let round = 0; round < maxArticles; round++) {
                for (let i = 0; i < cleanSymbols.length; i++) {
                    const sym = cleanSymbols[i];
                    const list = perSymbolArticles[sym] || [];
                    if (list.length === 0) continue;
                    const article = list.shift();
                    if (!article || !validateArticle(article)) continue;
                    collected.push(formatArticle(article, true, sym, round));
                    if (collected.length >= maxArticles) break;
                }
                if (collected.length >= maxArticles) break;
            }

            if (collected.length > 0) {
                // Sort by datetime desc
                collected.sort((a, b) => (b.datetime || 0) - (a.datetime || 0));
                return collected.slice(0, maxArticles);
            }
            // If none collected, fall through to general news
        }

        // General market news fallback or when no symbols provided
        const generalUrl = `${FINNHUB_BASE_URL}/news?category=general&token=${token}`;
        const general = await fetchJSON<RawNewsArticle[]>(generalUrl, 300);

        const seen = new Set<string>();
        const unique: RawNewsArticle[] = [];
        for (const art of general || []) {
            if (!validateArticle(art)) continue;
            const key = `${art.id}-${art.url}-${art.headline}`;
            if (seen.has(key)) continue;
            seen.add(key);
            unique.push(art);
            if (unique.length >= 20) break; // cap early before final slicing
        }

        const formatted = unique.slice(0, maxArticles).map((a, idx) => formatArticle(a, false, undefined, idx));
        return formatted;
    } catch (err) {
        console.error('getNews error:', err);
        throw new Error('Failed to fetch news');
    }
}

// Fetch stock details by symbol
export const getStocksDetails = cache(async (symbol: string) => {
    const cleanSymbol = symbol.trim().toUpperCase();

    try {
        const [quoteResult, profile, financials] = await Promise.all([
            // Quote: symbol-keyed shared cache. One upstream call serves every
            // user watching this symbol, and a failure degrades to last-good.
            getCached(`quote:${cleanSymbol}`, () =>
                resilientFetchJSON(
                    `${FINNHUB_BASE_URL}/quote?symbol=${cleanSymbol}&token=${NEXT_PUBLIC_FINNHUB_API_KEY}`,
                    { label: `quote:${cleanSymbol}` }
                )
            ),
            // Profile: rarely changes, 1hr via Next's own cache.
            fetchJSON(
                `${FINNHUB_BASE_URL}/stock/profile2?symbol=${cleanSymbol}&token=${NEXT_PUBLIC_FINNHUB_API_KEY}`,
                3600
            ),
            // Metrics incl. volatility: 30min.
            fetchJSON(
                `${FINNHUB_BASE_URL}/stock/metric?symbol=${cleanSymbol}&metric=all&token=${NEXT_PUBLIC_FINNHUB_API_KEY}`,
                1800
            ),
        ]);

        const quote = quoteResult.value;
        const quoteData = quote as QuoteData;
        const freshness: Freshness = quoteResult.freshness;
        const profileData = profile as ProfileData;
        const financialsData = financials as FinancialsData;

        // Check if we got valid quote and profile data
        if (!quoteData?.c || !profileData?.name) {
            throw new MarketDataError(
                'not_found',
                `No market data available for ${cleanSymbol}`
            );
        }

        const changePercent = quoteData.dp || 0;
        const metric = (financialsData?.metric ?? {}) as Record<string, unknown>;
        const peRatio = (metric.peNormalizedAnnual as number | undefined) ?? null;

        const num = (v: unknown): number | null =>
            typeof v === 'number' && Number.isFinite(v) ? v : null;

        return {
            symbol: cleanSymbol,
            company: profileData?.name,
            currentPrice: quoteData.c,
            changePercent,
            priceFormatted: formatPrice(quoteData.c),
            changeFormatted: formatChangePercent(changePercent),
            peRatio: peRatio?.toFixed(1) || '—',
            marketCapFormatted: formatMarketCapValue(
                profileData?.marketCapitalization || 0
            ),

            avgVolume10Day: num(metric['10DayAverageTradingVolume']),
            avgVolume3Month: num(metric['3MonthAverageTradingVolume']),

            /**
             * Approximate intraday path from the five points the quote gives us.
             * NOT a true tick series — labelled as such in the UI. Finnhub's
             * candle endpoint is paid, and this costs zero extra calls.
             */
            sparkline: [
                num((quote as Record<string, unknown>).pc),
                num((quote as Record<string, unknown>).o),
                ...(((quote as Record<string, unknown>).c as number) >=
                    ((quote as Record<string, unknown>).o as number)
                    ? [num((quote as Record<string, unknown>).l), num((quote as Record<string, unknown>).h)]
                    : [num((quote as Record<string, unknown>).h), num((quote as Record<string, unknown>).l)]),
                num((quote as Record<string, unknown>).c),
            ].filter((n): n is number => n !== null),

            // --- Raw inputs for the meaningful-change engine ------------------
            // These come from calls we ALREADY make and cache, so surfacing them
            // costs no extra Finnhub requests.
            previousClose: num((quoteData as Record<string, unknown>).pc),
            openPrice: num((quoteData as Record<string, unknown>).o),
            /** Finnhub "3MonthADReturnStd": annualized daily-return stdev, %. */
            annualizedVolatilityPct: num(metric['3MonthADReturnStd']),
            week52High: num(metric['52WeekHigh']),
            week52Low: num(metric['52WeekLow']),
            fetchedAt: Date.now(),
            freshness,
            quoteAgeMs: quoteResult.ageMs,
        };
    } catch (error) {
        // Preserve the typed error. Re-wrapping in a generic Error would
        // discard `kind`/`isRetryable` and leave callers unable to tell an
        // invalid symbol from a rate limit.
        if (error instanceof MarketDataError) {
            // 404 and 429 are both expected on a free tier — a mistyped symbol
            // and a burst limit aren't incidents worth an error-level log.
            if (
                error.kind !== 'not_found' &&
                error.kind !== 'rate_limited' &&
                error.kind !== 'unauthorized'
            ) {
                console.error(`Quote failed for ${cleanSymbol}:`, error.message);
            }
            throw error;
        }

        console.error(`Unexpected error for ${cleanSymbol}:`, error);
        throw new MarketDataError(
            'upstream_error',
            `Failed to fetch details for ${cleanSymbol}`
        );
    }
});
export const searchStocks = cache(
    async (query?: string): Promise<StockWithWatchlistStatus[]> => {
        try {
            const session = await auth.api.getSession({
                headers: await headers(),
            });
            if (!session?.user) redirect('/sign-in');

            const userWatchlistSymbols = await getWatchlistSymbolsByEmail(
                session.user.email
            );

            const token = process.env.FINNHUB_API_KEY ?? NEXT_PUBLIC_FINNHUB_API_KEY;
            if (!token) {
                // If no token, log and return empty to avoid throwing per requirements
                console.error(
                    'Error in stock search:',
                    new Error('FINNHUB API key is not configured')
                );
                return [];
            }

            const trimmed = typeof query === 'string' ? query.trim() : '';

            let results: FinnhubSearchResult[] = [];

            if (!trimmed) {
                // Fetch top 10 popular symbols' profiles
                // Six, not ten: this is a dropdown seed, not a feature. Fetched
                // four at a time so it can't burst-limit the page that renders it.
                const top = POPULAR_STOCK_SYMBOLS.slice(0, 6);

                const profiles = await mapWithConcurrency(top, 4, async (sym) => {
                    try {
                        const url = `${FINNHUB_BASE_URL}/stock/profile2?symbol=${encodeURIComponent(
                            sym
                        )}&token=${token}`;
                        const profile = await fetchJSON<any>(url, 3600);
                        return { sym, profile };
                    } catch (e) {
                        // Rate limits are expected on a free tier and this is a
                        // non-essential dropdown seed — a missing entry is fine.
                        if (
                            !(e instanceof MarketDataError && e.kind === 'rate_limited')
                        ) {
                            console.error('Error fetching profile2 for', sym, e);
                        }
                        return { sym, profile: null };
                    }
                });

                results = profiles
                    .map(({ sym, profile }) => {
                        const symbol = sym.toUpperCase();
                        const name: string | undefined =
                            profile?.name || profile?.ticker || undefined;
                        const exchange: string | undefined = profile?.exchange || undefined;
                        if (!name) return undefined;
                        const r: FinnhubSearchResult = {
                            symbol,
                            description: name,
                            displaySymbol: symbol,
                            type: 'Common Stock',
                        };
                        // We don't include exchange in FinnhubSearchResult type, so carry via mapping later using profile
                        // To keep pipeline simple, attach exchange via closure map stage
                        // We'll reconstruct exchange when mapping to final type
                        (r as any).__exchange = exchange; // internal only
                        return r;
                    })
                    .filter((x): x is FinnhubSearchResult => Boolean(x));
            } else {
                const url = `${FINNHUB_BASE_URL}/search?q=${encodeURIComponent(
                    trimmed
                )}&token=${token}`;
                const data = await fetchJSON<FinnhubSearchResponse>(url, 1800);
                results = Array.isArray(data?.result) ? data.result : [];
            }

            const mapped: StockWithWatchlistStatus[] = results
                .map((r) => {
                    const upper = (r.symbol || '').toUpperCase();
                    const name = r.description || upper;
                    const exchangeFromDisplay =
                        (r.displaySymbol as string | undefined) || undefined;
                    const exchangeFromProfile = (r as any).__exchange as
                        | string
                        | undefined;
                    const exchange = exchangeFromDisplay || exchangeFromProfile || 'US';
                    const type = r.type || 'Stock';
                    const item: StockWithWatchlistStatus = {
                        symbol: upper,
                        name,
                        exchange,
                        type,
                        isInWatchlist: userWatchlistSymbols.includes(
                            r.symbol.toUpperCase()
                        ),
                    };
                    return item;
                })
                .slice(0, 15);

            return mapped;
        } catch (err) {
            console.error('Error in stock search:', err);
            return [];
        }
    }
);