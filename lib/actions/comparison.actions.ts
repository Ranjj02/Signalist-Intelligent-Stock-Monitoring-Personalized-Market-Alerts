'use server';

import { auth } from '@/lib/better-auth/auth';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { connectToDatabase } from '@/database/mongoose';
import { ComparisonGroup } from '@/database/models/comparisonGroup.model';
import { getStocksDetails } from '@/lib/actions/finhub.actions';
import { dailySigmaPct } from '@/lib/market/meaningfulChange';
import { analyseGroup, type PeerMember } from '@/lib/market/peerComparison';
import { GROUP_KEYS } from '@/lib/market/groupKeys';
import { PRESET_GROUPS } from '@/lib/market/presetGroups';
import { mapWithConcurrency } from '@/lib/market/mapWithConcurrency';
const MAX_PER_GROUP = 8; // caps the API cost of one page load

const requireUser = async () => {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) redirect('/sign-in');
    return session.user.id;
};

/** Read — returns all five slots, creating none. Empty slots are just empty. */
/**
 * Returns only groups the user has actually created. Empty slots stay hidden —
 * showing eight tabs when one is in use makes the page look abandoned. A new
 * user gets one starter group so there's somewhere to add to.
 */
export const getGroups = async () => {
    const userId = await requireUser();
    await connectToDatabase();

    const docs = await ComparisonGroup.find({ userId }).sort({ groupKey: 1 }).lean();

    if (docs.length === 0) {
        return [{ groupKey: 'wl1', name: 'My Group', symbols: [] }];
    }

    return docs.map((d) => ({
        groupKey: String(d.groupKey),
        name: String(d.name),
        symbols: (d.symbols ?? []).map((s) => ({
            symbol: String(s.symbol),
            company: String(s.company),
        })),
    }));
};

/** Read — live data + peer analysis for one group. */
export const getGroupAnalysis = async (groupKey: string) => {
    const userId = await requireUser();
    await connectToDatabase();

    const doc = await ComparisonGroup.findOne({ userId, groupKey }).lean();
    const symbols = doc?.symbols ?? [];
    if (symbols.length === 0) return null;

    // Four symbols at a time = 12 concurrent Finnhub calls at most. Firing all
    // of them at once trips the free tier's burst limit.
    const members: PeerMember[] = await mapWithConcurrency(symbols, 4, async (s) => {
        const symbol = String(s.symbol);

        // Per-symbol isolation, same as the watchlist: one dead peer must not
        // take down the comparison.
        try {
            const d = await getStocksDetails(symbol);
            return {
                symbol,
                company: d.company ?? String(s.company),
                changePercent: d.changePercent ?? null,
                sigmaDailyPct: dailySigmaPct(d.annualizedVolatilityPct ?? null),
                priceFormatted: d.priceFormatted ?? '—',
                score: 0,
                dataStatus: 'live' as const,
            };
        } catch {
            return {
                symbol,
                company: String(s.company),
                changePercent: null,
                sigmaDailyPct: null,
                priceFormatted: '—',
                score: 0,
                dataStatus: 'unavailable' as const,
            };
        }
    });

    return JSON.parse(JSON.stringify(analyseGroup(members)));
};
/** Mutation — {success, error} per the project error contract. */
export const addToGroup = async (
    groupKey: string,
    symbol: string,
    company: string
) => {
    try {
        const userId = await requireUser();
        if (!GROUP_KEYS.includes(groupKey as never)) {
            return { success: false, error: 'Unknown group' };
        }

        await connectToDatabase();
        const clean = symbol.trim().toUpperCase();
        // Finnhub's free tier covers US listings only. A suffixed symbol
        // (.NS, .BO, .L) will 403 forever, so reject it here rather than
        // letting the user add a row that can never load.
        if (clean.includes('.')) {
            return {
                success: false,
                error: 'Only US-listed symbols are supported on our data plan',
            };
        }
        const existing = await ComparisonGroup.findOne({ userId, groupKey }).lean();

        if (existing?.symbols?.some((s) => String(s.symbol) === clean)) {
            return { success: false, error: 'Already in this group' };
        }
        if ((existing?.symbols?.length ?? 0) >= MAX_PER_GROUP) {
            return { success: false, error: `Groups hold up to ${MAX_PER_GROUP} symbols` };
        }

        // $addToSet makes a double-click a no-op instead of a duplicate.
        await ComparisonGroup.updateOne(
            { userId, groupKey },
            {
                $addToSet: { symbols: { symbol: clean, company: company.trim() } },
                $set: { updatedAt: new Date() },
                $setOnInsert: {
                    name: `WL${GROUP_KEYS.indexOf(groupKey as never) + 1}`,
                },
            },
            { upsert: true }
        );

        revalidatePath('/compare');
        return { success: true, message: `${clean} added` };
    } catch (error) {
        console.error('addToGroup failed:', error);
        return { success: false, error: 'Could not add to group' };
    }
};

export const removeFromGroup = async (groupKey: string, symbol: string) => {
    try {
        const userId = await requireUser();
        await connectToDatabase();

        await ComparisonGroup.updateOne(
            { userId, groupKey },
            {
                $pull: { symbols: { symbol: symbol.trim().toUpperCase() } },
                $set: { updatedAt: new Date() },
            }
        );

        revalidatePath('/compare');
        return { success: true, message: 'Removed' };
    } catch (error) {
        console.error('removeFromGroup failed:', error);
        return { success: false, error: 'Could not remove' };
    }
};

export const renameGroup = async (groupKey: string, name: string) => {
    try {
        const userId = await requireUser();
        const clean = (name || '').trim().slice(0, 40);
        if (!clean) return { success: false, error: 'Name cannot be empty' };

        await connectToDatabase();
        await ComparisonGroup.updateOne(
            { userId, groupKey },
            { $set: { name: clean, updatedAt: new Date() } },
            { upsert: true }
        );

        revalidatePath('/compare');
        return { success: true, message: 'Renamed' };
    } catch (error) {
        console.error('renameGroup failed:', error);
        return { success: false, error: 'Could not rename' };
    }
};

/** Claims the lowest unused slot. Returns its key so the UI can navigate to it. */
export const createGroup = async () => {
    try {
        const userId = await requireUser();
        await connectToDatabase();

        const existing = await ComparisonGroup.find({ userId }, { groupKey: 1 }).lean();
        const taken = new Set(existing.map((d) => String(d.groupKey)));
        const free = GROUP_KEYS.find((k) => !taken.has(k));

        if (!free) {
            return {
                success: false,
                error: `You can have up to ${GROUP_KEYS.length} groups`,
            };
        }

        // upsert, not insert: two rapid clicks both target the same free slot,
        // and the unique index would reject the second. This makes it a no-op.
        await ComparisonGroup.updateOne(
            { userId, groupKey: free },
            {
                $setOnInsert: {
                    name: `Group ${taken.size + 1}`,
                    symbols: [],
                },
                $set: { updatedAt: new Date() },
            },
            { upsert: true }
        );

        revalidatePath('/compare');
        return { success: true, groupKey: free };
    } catch (error) {
        console.error('createGroup failed:', error);
        return { success: false, error: 'Could not create group' };
    }
};

export const deleteGroup = async (groupKey: string) => {
    try {
        const userId = await requireUser();
        await connectToDatabase();

        const count = await ComparisonGroup.countDocuments({ userId });
        if (count <= 1) {
            return { success: false, error: 'Keep at least one group' };
        }

        await ComparisonGroup.deleteOne({ userId, groupKey });
        revalidatePath('/compare');
        return { success: true };
    } catch (error) {
        console.error('deleteGroup failed:', error);
        return { success: false, error: 'Could not delete group' };
    }
};

/**
 * Fills a group from a curated preset.
 *
 * Replaces rather than merges: the user clicked a named peer set, so they want
 * that set — silently mixing it with leftovers would produce a group that
 * matches neither what they picked nor what they had.
 */
export const applyPreset = async (groupKey: string, presetId: string) => {
    try {
        const userId = await requireUser();

        if (!GROUP_KEYS.includes(groupKey as never)) {
            return { success: false, error: 'Unknown group' };
        }

        const preset = PRESET_GROUPS.find((p) => p.id === presetId);
        if (!preset) return { success: false, error: 'Unknown preset' };

        await connectToDatabase();

        await ComparisonGroup.updateOne(
            { userId, groupKey },
            {
                $set: {
                    name: preset.name,
                    symbols: preset.symbols,
                    updatedAt: new Date(),
                },
            },
            { upsert: true }
        );

        revalidatePath('/compare');
        return { success: true, message: `${preset.name} loaded` };
    } catch (error) {
        console.error('applyPreset failed:', error);
        return { success: false, error: 'Could not load preset' };
    }
};