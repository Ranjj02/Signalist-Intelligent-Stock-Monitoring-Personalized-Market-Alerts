// 'use server';

// import { connectToDatabase } from '@/database/mongoose';
// import { Watchlist } from '@/database/models/watchlist.model';
// import { revalidatePath } from 'next/cache';
// import { auth } from '../better-auth/auth';
// import { headers } from 'next/headers';
// import { redirect } from 'next/navigation';
// import { getStocksDetails } from '@/lib/actions/finhub.actions';
// import { WatchlistSnapshot } from '@/database/models/watchlistSnapshot.model';
// import { evaluateChange } from '@/lib/market/meaningfulChange';
// import { MarketDataError } from '@/lib/market/fetchWithResilience';
// import { getSensitivity } from '@/lib/actions/preferences.actions';
// // Add stock to watchlist
// import { mapWithConcurrency } from '@/lib/market/mapWithConcurrency';
// export const addToWatchlist = async (symbol: string, company: string) => {
//     try {
//         const session = await auth.api.getSession({
//             headers: await headers(),
//         });
//         if (!session?.user) redirect('/sign-in');

//         // Check if stock already exists in watchlist
//         const existingItem = await Watchlist.findOne({
//             userId: session.user.id,
//             symbol: symbol.toUpperCase(),
//         });

//         if (existingItem) {
//             return { success: false, error: 'Stock already in watchlist' };
//         }

//         // Add to watchlist
//         const newItem = new Watchlist({
//             userId: session.user.id,
//             symbol: symbol.toUpperCase(),
//             company: company.trim(),
//         });

//         await newItem.save();
//         revalidatePath('/watchlist');

//         return { success: true, message: 'Stock added to watchlist' };
//     } catch (error) {
//         // 11000 = duplicate key. Two rapid clicks can both pass the findOne
//         // check before either writes; the unique index catches it. That is
//         // success from the user's point of view, not an error.
//         if ((error as { code?: number })?.code === 11000) {
//             return { success: false, error: 'Stock already in watchlist' };
//         }
//         console.error('Error adding to watchlist:', error);
//         return { success: false, error: 'Failed to add stock to watchlist' };
//     }
// };

// // Remove stock from watchlist
// export const removeFromWatchlist = async (symbol: string) => {
//     try {
//         const session = await auth.api.getSession({
//             headers: await headers(),
//         });
//         if (!session?.user) redirect('/sign-in');

//         // Remove from watchlist
//         await Watchlist.deleteOne({
//             userId: session.user.id,
//             symbol: symbol.toUpperCase(),
//         });
//         revalidatePath('/watchlist');

//         return { success: true, message: 'Stock removed from watchlist' };
//     } catch (error) {
//         console.error('Error removing from watchlist:', error);
//         throw new Error('Failed to remove stock from watchlist');
//     }
// };

// // Get user's watchlist with stock data
// // Get user's watchlist, enriched with change signals vs what they last saw
// export const getWatchlistWithData = async () => {
//     const session = await auth.api.getSession({ headers: await headers() });
//     if (!session?.user) redirect('/sign-in');

//     await connectToDatabase();
//     const userId = session.user.id;

//     const [watchlist, snapshots, sensitivity] = await Promise.all([
//         Watchlist.find({ userId }).sort({ addedAt: -1 }).lean(),
//         WatchlistSnapshot.find({ userId }).lean(),
//         getSensitivity(),
//     ]);

//     if (watchlist.length === 0) return [];

//     // Index snapshots by symbol for O(1) lookup instead of a nested scan.
//     const snapshotBySymbol = new Map(
//         snapshots.map((s) => [String(s.symbol).toUpperCase(), s])
//     );

//     const rows = await mapWithConcurrency(watchlist, 4, async (item) => {
//             const symbol = String(item.symbol).toUpperCase();
//             const snap = snapshotBySymbol.get(symbol);
//             const lastSeen52WHigh = snap?.lastSeen52WHigh ?? null;
//             const lastSeen52WLow = snap?.lastSeen52WLow ?? null;

//             // Per-symbol isolation: one dead symbol must never take down the
//             // whole page. Degrade to the stored record instead.
//             try {
//                 const s = await getStocksDetails(symbol);

//                 const verdict = evaluateChange({
//                     symbol,
//                     currentPrice: s.currentPrice ?? null,
//                     previousClose: s.previousClose ?? null,
//                     openPrice: s.openPrice ?? null,
//                     changePercent: s.changePercent ?? null,
//                     annualizedVolatilityPct: s.annualizedVolatilityPct ?? null,
//                     week52High: s.week52High ?? null,
//                     week52Low: s.week52Low ?? null,
//                     lastSeenPrice: snap?.lastSeenPrice ?? null,
//                     lastSeenAt: snap?.lastSeenAt ? new Date(snap.lastSeenAt) : null,
//                     avgVolume10Day: s.avgVolume10Day ?? null,
//                     avgVolume3Month: s.avgVolume3Month ?? null,
//                     sensitivity,
//                     lastSeen52WHigh,
//                     lastSeen52WLow,
//                     lastSeenSigmaPct: snap?.lastSeenSigmaPct ?? null,
//                 });

//                 return {
//                     symbol,
//                     company: s.company ?? item.company,
//                     currentPrice: s.currentPrice,
//                     priceFormatted: s.priceFormatted,
//                     changeFormatted: s.changeFormatted,
//                     changePercent: s.changePercent,
//                     marketCap: s.marketCapFormatted,
//                     peRatio: s.peRatio,

//                     dataStatus: 'live' as const,
//                     fetchedAt: s.fetchedAt,

//                     lastSeenAt: snap?.lastSeenAt
//                         ? new Date(snap.lastSeenAt).toISOString()
//                         : null,
//                     isNew: !snap,

//                     score: verdict.score,
//                     level: verdict.level,
//                     headline: verdict.headline,
//                     signals: verdict.signals,
//                     sinceLastSeenPct: verdict.sinceLastSeenPct,
//                     moveInSigmas: verdict.moveInSigmas,
//                     sigmaDailyPct: verdict.sigmaDailyPct,
//                     confidence: verdict.confidence,
//                     sparkline: s.sparkline ?? [],
//                     nearMisses: verdict.nearMisses,
//                     volumeRatio: verdict.volumeRatio,
//                     pctFrom52WHigh: verdict.pctFrom52WHigh,
//                     pctFrom52WLow: verdict.pctFrom52WLow,
//                     openPrice: s.openPrice ?? null,
//                     previousClose: s.previousClose ?? null,
//                     week52High: s.week52High ?? null,
//                     week52Low: s.week52Low ?? null,
//                     freshnessLabel: s.freshness ?? null,
//                 };

//             } catch (err) {
//                 // Distinguish permanent from transient. A delisted symbol will
//                 // never recover and the user should remove it; a rate limit
//                 // will resolve on its own. Same failure path, different advice.
//                 const isGone =
//                     err instanceof MarketDataError && err.kind === 'not_found';

//                 if (!isGone) {
//                     console.error(`watchlist: quote failed for ${symbol}`, err);
//                 }

//                 return {
//                     symbol,
//                     company: item.company,
//                     currentPrice: snap?.lastSeenPrice ?? null,
//                     priceFormatted: snap?.lastSeenPrice
//                         ? `$${snap.lastSeenPrice.toFixed(2)}`
//                         : '—',
//                     changeFormatted: '—',
//                     changePercent: null,
//                     marketCap: '—',
//                     peRatio: '—',

//                     dataStatus: (isGone ? 'delisted' : 'unavailable') as
//                         | 'delisted'
//                         | 'unavailable',
//                     fetchedAt: null,

//                     lastSeenAt: snap?.lastSeenAt
//                         ? new Date(snap.lastSeenAt).toISOString()
//                         : null,
//                     isNew: !snap,

//                     score: 0,
//                     level: 'quiet' as const,
//                     headline: isGone
//                         ? 'No longer covered by our data provider — consider removing it.'
//                         : 'Live data temporarily unavailable — showing your last seen price.',
//                     signals: [],
//                     sinceLastSeenPct: null,
//                     moveInSigmas: null,
//                     sigmaDailyPct: null,
//                     confidence: 'low' as const,
//                 };
//             }
            
//         })
//     ;

//     // Highest-attention first. This is the "smart" in smart watchlist: the
//     // ordering itself is the recommendation.
//     rows.sort((a, b) => b.score - a.score);

//     console.table(
//         rows.map((r) => ({
//             symbol: r.symbol,
//             price: r.currentPrice,
//             chg: r.changePercent,
//             sigma: r.sigmaDailyPct,
//             sigmas: r.moveInSigmas,
//             score: r.score,
//             level: r.level,
//             isNew: r.isNew,
//             status: r.dataStatus,
//             conf: r.confidence,
//         }))
//     );

//     return JSON.parse(JSON.stringify(rows));
// };

// /**
//  * Commits "I have reviewed these" for the given symbols.
//  *
//  * The client sends the prices it actually rendered, because "seen" means the
//  * user saw THAT number — re-fetching here would record a price they never saw
//  * and silently swallow any move that happened in between.
//  *
//  * Idempotent: upsert against the unique (userId, symbol) index, so double
//  * clicks and two devices racing are both harmless.
//  */
// export const markWatchlistAsSeen = async (
//     entries: {
//         symbol: string;
//         price: number | null;
//         week52High: number | null;
//         week52Low: number | null;
//         sigmaPct: number | null;
//     }[]
// ) => {
//     try {
//         const session = await auth.api.getSession({ headers: await headers() });
//         if (!session?.user) redirect('/sign-in');

//         await connectToDatabase();
//         const userId = session.user.id;

//         const valid = (entries || []).filter(
//             (e) =>
//                 e &&
//                 typeof e.symbol === 'string' &&
//                 e.symbol.trim().length > 0 &&
//                 typeof e.price === 'number' &&
//                 Number.isFinite(e.price) &&
//                 e.price > 0
//         );

//         if (valid.length === 0) {
//             return { success: true, message: 'Nothing to mark as seen' };
//         }

//         await WatchlistSnapshot.bulkWrite(
//             valid.map((e) => ({
//                 updateOne: {
//                     filter: { userId, symbol: e.symbol.trim().toUpperCase() },
//                     update: {
//                         $set: {
//                             lastSeenPrice: e.price as number,
//                             lastSeen52WHigh: e.week52High,
//                             lastSeen52WLow: e.week52Low,
//                             lastSeenSigmaPct: e.sigmaPct,
//                             lastSeenAt: new Date(),
//                         },
//                     },
//                     upsert: true,
//                 },
//             })),
//             { ordered: false } // one bad row must not abort the rest
//         );

//         revalidatePath('/watchlist');
//         return { success: true, message: `Marked ${valid.length} as reviewed` };
//     } catch (error) {
//         console.error('Error marking watchlist as seen:', error);
//         return { success: false, error: 'Failed to mark as reviewed' };
//     }
// };

// // Get user's watchlist
// export const getUserWatchlist = async () => {
//     try {
//         const session = await auth.api.getSession({
//             headers: await headers(),
//         });
//         if (!session?.user) redirect('/sign-in');

//         const watchlist = await Watchlist.find({ userId: session.user.id })
//             .sort({ addedAt: -1 })
//             .lean();

//         return JSON.parse(JSON.stringify(watchlist));
//     } catch (error) {
//         console.error('Error fetching watchlist:', error);
//         throw new Error('Failed to fetch watchlist');
//     }
// }

// export async function getWatchlistSymbolsByEmail(email: string): Promise<string[]> {
//     if (!email) return [];

//     try {
//         const mongoose = await connectToDatabase();
//         const db = mongoose.connection.db;
//         if (!db) throw new Error('MongoDB connection not found');

//         // Better Auth stores users in the "user" collection
//         const user = await db.collection('user').findOne<{ _id?: unknown; id?: string; email?: string }>({ email });

//         if (!user) return [];

//         const userId = (user.id as string) || String(user._id || '');
//         if (!userId) return [];

//         const items = await Watchlist.find({ userId }, { symbol: 1 }).lean();
//         return items.map((i) => String(i.symbol));
//     } catch (err) {
//         console.error('getWatchlistSymbolsByEmail error:', err);
//         return [];
//     }
// }


'use server';

import { connectToDatabase } from '@/database/mongoose';
import { Watchlist } from '@/database/models/watchlist.model';
import { WatchlistSnapshot } from '@/database/models/watchlistSnapshot.model';
import { revalidatePath } from 'next/cache';
import { auth } from '../better-auth/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getStocksDetails } from '@/lib/actions/finhub.actions';
import { getSensitivity } from '@/lib/actions/preferences.actions';
import { evaluateChange } from '@/lib/market/meaningfulChange';
import { MarketDataError } from '@/lib/market/fetchWithResilience';
import { mapWithConcurrency } from '@/lib/market/mapWithConcurrency';

/**
 * ERROR CONTRACT
 * --------------
 * Mutations return { success, error } — the caller is a button that must show a
 * toast and roll back its optimistic update.
 * Reads throw — the caller is a page, and error.tsx already handles it.
 */

// Add stock to watchlist
export const addToWatchlist = async (symbol: string, company: string) => {
    try {
        const session = await auth.api.getSession({ headers: await headers() });
        if (!session?.user) redirect('/sign-in');

        const existingItem = await Watchlist.findOne({
            userId: session.user.id,
            symbol: symbol.toUpperCase(),
        });

        if (existingItem) {
            return { success: false, error: 'Stock already in watchlist' };
        }

        const newItem = new Watchlist({
            userId: session.user.id,
            symbol: symbol.toUpperCase(),
            company: company.trim(),
        });

        await newItem.save();
        revalidatePath('/watchlist');

        return { success: true, message: 'Stock added to watchlist' };
    } catch (error) {
        // 11000 = duplicate key. Two rapid clicks can both pass the findOne
        // check before either writes; the unique index catches it. That is
        // success from the user's point of view, not an error.
        if ((error as { code?: number })?.code === 11000) {
            return { success: false, error: 'Stock already in watchlist' };
        }
        console.error('Error adding to watchlist:', error);
        return { success: false, error: 'Failed to add stock to watchlist' };
    }
};

// Remove stock from watchlist
export const removeFromWatchlist = async (symbol: string) => {
    try {
        const session = await auth.api.getSession({ headers: await headers() });
        if (!session?.user) redirect('/sign-in');

        await Watchlist.deleteOne({
            userId: session.user.id,
            symbol: symbol.toUpperCase(),
        });
        revalidatePath('/watchlist');

        return { success: true, message: 'Stock removed from watchlist' };
    } catch (error) {
        console.error('Error removing from watchlist:', error);
        return { success: false, error: 'Failed to remove stock from watchlist' };
    }
};

// Get user's watchlist, enriched with change signals vs what they last saw
export const getWatchlistWithData = async () => {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) redirect('/sign-in');

    await connectToDatabase();
    const userId = session.user.id;

    // Three independent reads — run them together rather than sequentially.
    const [watchlist, snapshots, sensitivity] = await Promise.all([
        Watchlist.find({ userId }).sort({ addedAt: -1 }).lean(),
        WatchlistSnapshot.find({ userId }).lean(),
        getSensitivity(),
    ]);

    if (watchlist.length === 0) return [];

    // Index snapshots by symbol for O(1) lookup instead of a nested scan.
    const snapshotBySymbol = new Map(
        snapshots.map((s) => [String(s.symbol).toUpperCase(), s])
    );

    // Four at a time = 12 concurrent Finnhub calls at most. Firing every symbol
    // at once trips the free tier's burst limit even well inside the per-minute
    // allowance.
    const rows = await mapWithConcurrency(watchlist, 4, async (item) => {
        const symbol = String(item.symbol).toUpperCase();
        const snap = snapshotBySymbol.get(symbol);

        // Per-symbol isolation: one dead symbol must never take down the whole
        // page. Degrade to the stored record instead.
        try {
            const s = await getStocksDetails(symbol);

            const verdict = evaluateChange({
                symbol,
                currentPrice: s.currentPrice ?? null,
                previousClose: s.previousClose ?? null,
                openPrice: s.openPrice ?? null,
                changePercent: s.changePercent ?? null,
                annualizedVolatilityPct: s.annualizedVolatilityPct ?? null,
                week52High: s.week52High ?? null,
                week52Low: s.week52Low ?? null,
                lastSeenPrice: snap?.lastSeenPrice ?? null,
                lastSeenAt: snap?.lastSeenAt ? new Date(snap.lastSeenAt) : null,
                avgVolume10Day: s.avgVolume10Day ?? null,
                avgVolume3Month: s.avgVolume3Month ?? null,
                lastSeen52WHigh: snap?.lastSeen52WHigh ?? null,
                lastSeen52WLow: snap?.lastSeen52WLow ?? null,
                lastSeenSigmaPct: snap?.lastSeenSigmaPct ?? null,
                sensitivity,
            });

            return {
                symbol,
                company: s.company ?? item.company,
                currentPrice: s.currentPrice,
                priceFormatted: s.priceFormatted,
                changeFormatted: s.changeFormatted,
                changePercent: s.changePercent,
                marketCap: s.marketCapFormatted,
                peRatio: s.peRatio,

                dataStatus: 'live' as const,
                fetchedAt: s.fetchedAt,
                freshnessLabel: s.freshness ?? null,

                lastSeenAt: snap?.lastSeenAt
                    ? new Date(snap.lastSeenAt).toISOString()
                    : null,
                isNew: !snap,

                score: verdict.score,
                level: verdict.level,
                headline: verdict.headline,
                signals: verdict.signals,
                nearMisses: verdict.nearMisses,
                sinceLastSeenPct: verdict.sinceLastSeenPct,
                moveInSigmas: verdict.moveInSigmas,
                sigmaDailyPct: verdict.sigmaDailyPct,
                confidence: verdict.confidence,
                volumeRatio: verdict.volumeRatio,
                pctFrom52WHigh: verdict.pctFrom52WHigh,
                pctFrom52WLow: verdict.pctFrom52WLow,

                sparkline: s.sparkline ?? [],
                openPrice: s.openPrice ?? null,
                previousClose: s.previousClose ?? null,
                week52High: s.week52High ?? null,
                week52Low: s.week52Low ?? null,
                sensitivity,
            };
        } catch (err) {
            // Distinguish permanent from transient. A delisted symbol will never
            // recover and the user should remove it; a rate limit will resolve
            // on its own. Same failure path, different advice.
            // Distinguish permanent from transient. A delisted symbol or one
            // outside our data plan will never recover and the user should
            // remove it; a rate limit resolves on its own.
            const isGone =
                err instanceof MarketDataError &&
                (err.kind === 'not_found' || err.kind === 'unauthorized');

            if (!isGone) {
                console.error(`watchlist: quote failed for ${symbol}`, err);
            }

            // Shape must match the success branch exactly — the dialog reads
            // these fields unconditionally.
            return {
                symbol,
                company: item.company,
                currentPrice: snap?.lastSeenPrice ?? null,
                priceFormatted: snap?.lastSeenPrice
                    ? `$${snap.lastSeenPrice.toFixed(2)}`
                    : '—',
                changeFormatted: '—',
                changePercent: null,
                marketCap: '—',
                peRatio: '—',

                dataStatus: (isGone ? 'delisted' : 'unavailable') as
                    | 'delisted'
                    | 'unavailable',
                fetchedAt: null,
                freshnessLabel: null,

                lastSeenAt: snap?.lastSeenAt
                    ? new Date(snap.lastSeenAt).toISOString()
                    : null,
                isNew: !snap,

                score: 0,
                level: 'quiet' as const,
                headline: isGone
                    ? 'No longer covered by our data provider — consider removing it.'
                    : 'Live data temporarily unavailable — showing your last seen price.',
                signals: [],
                nearMisses: [],
                sinceLastSeenPct: null,
                moveInSigmas: null,
                sigmaDailyPct: null,
                confidence: 'low' as const,
                volumeRatio: null,
                pctFrom52WHigh: null,
                pctFrom52WLow: null,

                sparkline: [],
                openPrice: null,
                previousClose: null,
                week52High: null,
                week52Low: null,
                sensitivity,
            };
        }
    });

    // Highest-attention first. This is the "smart" in smart watchlist: the
    // ordering itself is the recommendation.
    rows.sort((a, b) => b.score - a.score);

    return JSON.parse(JSON.stringify(rows));
};

/**
 * Commits "I have reviewed these" for the given symbols.
 *
 * The client sends the values it actually rendered, because "seen" means the
 * user saw THOSE numbers — re-fetching here would record a price they never saw
 * and silently swallow any move that happened in between.
 *
 * Storing the 52-week levels and sigma alongside the price is what makes the
 * "new extreme" and "volatility regime" signals possible.
 *
 * Idempotent: upsert against the unique (userId, symbol) index, so double
 * clicks and two devices racing are both harmless.
 */
export const markWatchlistAsSeen = async (
    entries: {
        symbol: string;
        price: number | null;
        week52High: number | null;
        week52Low: number | null;
        sigmaPct: number | null;
    }[]
) => {
    try {
        const session = await auth.api.getSession({ headers: await headers() });
        if (!session?.user) redirect('/sign-in');

        await connectToDatabase();
        const userId = session.user.id;

        const valid = (entries || []).filter(
            (e) =>
                e &&
                typeof e.symbol === 'string' &&
                e.symbol.trim().length > 0 &&
                typeof e.price === 'number' &&
                Number.isFinite(e.price) &&
                e.price > 0
        );

        if (valid.length === 0) {
            return { success: true, message: 'Nothing to mark as seen', undoable: [] as string[] };
        }

        // Read the current snapshots first so we can preserve them as the undo
        // target. Two round trips instead of one, but a destructive action with
        // no way back is worse than 30ms.
        const symbols = valid.map((e) => e.symbol.trim().toUpperCase());
        const existing = await WatchlistSnapshot.find({
            userId,
            symbol: { $in: symbols },
        }).lean();

        const prevBySymbol = new Map(
            existing.map((s) => [String(s.symbol).toUpperCase(), s])
        );

        await WatchlistSnapshot.bulkWrite(
            valid.map((e) => {
                const symbol = e.symbol.trim().toUpperCase();
                const prev = prevBySymbol.get(symbol);

                return {
                    updateOne: {
                        filter: { userId, symbol },
                        update: {
                            $set: {
                                lastSeenPrice: e.price as number,
                                lastSeen52WHigh: e.week52High,
                                lastSeen52WLow: e.week52Low,
                                lastSeenSigmaPct: e.sigmaPct,
                                lastSeenAt: new Date(),

                                // Shift the old values into the undo slot.
                                previousSeenPrice: prev?.lastSeenPrice ?? null,
                                previousSeen52WHigh: prev?.lastSeen52WHigh ?? null,
                                previousSeen52WLow: prev?.lastSeen52WLow ?? null,
                                previousSeenSigmaPct: prev?.lastSeenSigmaPct ?? null,
                                previousSeenAt: prev?.lastSeenAt ?? null,
                            },
                        },
                        upsert: true,
                    },
                };
            }),
            { ordered: false }
        );

        revalidatePath('/watchlist');
       
    return { success: true, message: `Marked ${valid.length} as reviewed` };
    } catch (error) {
        console.error('Error marking watchlist as seen:', error);
        return { success: false, error: 'Failed to mark as reviewed', undoable: [] as string[] };
    }
};

// Get user's watchlist (raw, no market data) — read path, so it throws.
export const getUserWatchlist = async () => {
    try {
        const session = await auth.api.getSession({ headers: await headers() });
        if (!session?.user) redirect('/sign-in');

        const watchlist = await Watchlist.find({ userId: session.user.id })
            .sort({ addedAt: -1 })
            .lean();

        return JSON.parse(JSON.stringify(watchlist));
    } catch (error) {
        console.error('Error fetching watchlist:', error);
        throw error; // read path — error.tsx renders the fallback
    }
};

export async function getWatchlistSymbolsByEmail(email: string): Promise<string[]> {
    if (!email) return [];

    try {
        const mongoose = await connectToDatabase();
        const db = mongoose.connection.db;
        if (!db) throw new Error('MongoDB connection not found');

        // Better Auth stores users in the "user" collection
        const user = await db
            .collection('user')
            .findOne<{ _id?: unknown; id?: string; email?: string }>({ email });

        if (!user) return [];

        const userId = (user.id as string) || String(user._id || '');
        if (!userId) return [];

        const items = await Watchlist.find({ userId }, { symbol: 1 }).lean();
        return items.map((i) => String(i.symbol));
    } catch (err) {
        console.error('getWatchlistSymbolsByEmail error:', err);
        return [];
    }
}

/**
 * Restores the snapshot that mark-as-reviewed replaced.
 *
 * One level deep only. A full history would be a different product; this exists
 * so a misclick on "Mark all reviewed" doesn't silently destroy every delta on
 * the page.
 *
 * Symbols with no previous snapshot (marked for the first time) are DELETED
 * rather than restored to a phantom baseline — before that click they had no
 * baseline at all, so that is the correct state to return to.
 */
export const undoMarkAsSeen = async (symbols: string[]) => {
    try {
        const session = await auth.api.getSession({ headers: await headers() });
        if (!session?.user) redirect('/sign-in');

        await connectToDatabase();
        const userId = session.user.id;

        const clean = (symbols || [])
            .filter((s) => typeof s === 'string' && s.trim())
            .map((s) => s.trim().toUpperCase());

        if (clean.length === 0) return { success: false, error: 'Nothing to undo' };

        const snaps = await WatchlistSnapshot.find({
            userId,
            symbol: { $in: clean },
        }).lean();

        // Narrow to a concrete number so Mongoose's required-field typing is
        // satisfied — the filter proves it, but TS can't infer that from .lean().
        const toRestore = snaps
            .map((s) => ({
                symbol: String(s.symbol),
                price: typeof s.previousSeenPrice === 'number' ? s.previousSeenPrice : null,
                high: s.previousSeen52WHigh ?? null,
                low: s.previousSeen52WLow ?? null,
                sigma: s.previousSeenSigmaPct ?? null,
                at: s.previousSeenAt ?? null,
            }))
            .filter((s): s is typeof s & { price: number } => s.price !== null);

        const toDelete = snaps.filter(
            (s) => typeof s.previousSeenPrice !== 'number'
        );

        const ops = [
            ...toRestore.map((s) => ({
                updateOne: {
                    filter: { userId, symbol: s.symbol },
                    update: {
                        $set: {
                            lastSeenPrice: s.price,
                            lastSeen52WHigh: s.high,
                            lastSeen52WLow: s.low,
                            lastSeenSigmaPct: s.sigma,
                            lastSeenAt: s.at ?? new Date(),
                            // Undo is not itself undoable — clear the slot.
                            previousSeenPrice: null,
                            previousSeen52WHigh: null,
                            previousSeen52WLow: null,
                            previousSeenSigmaPct: null,
                            previousSeenAt: null,
                        },
                    },
                },
            })),
            ...toDelete.map((s) => ({
                deleteOne: { filter: { userId, symbol: String(s.symbol) } },
            })),
        ];

        if (ops.length === 0) return { success: false, error: 'Nothing to undo' };

        await WatchlistSnapshot.bulkWrite(ops, { ordered: false });
        revalidatePath('/watchlist');

        return { success: true, message: `Restored ${ops.length}` };
    } catch (error) {
        console.error('undoMarkAsSeen failed:', error);
        return { success: false, error: 'Could not undo' };
    }
};