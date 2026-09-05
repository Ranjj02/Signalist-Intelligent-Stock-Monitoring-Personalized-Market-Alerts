'use client';

import { useTransition } from 'react';
import { CheckCheck } from 'lucide-react';
import { toast } from 'sonner';
import { markWatchlistAsSeen } from '@/lib/actions/watchlist.actions';
import type { WatchlistRow } from '@/lib/market/rowTypes';

/**
 * Bulk "I've reviewed everything". Sends only rows with a live price — marking
 * a symbol as seen when we never showed a real number would corrupt the
 * baseline every future delta is measured against.
 */
export default function MarkAllSeenButton({ rows }: { rows: WatchlistRow[] }) {
    const [pending, startTransition] = useTransition();

    const payload = rows
        .filter(
            (r) =>
                r.dataStatus === 'live' &&
                typeof r.currentPrice === 'number' &&
                r.currentPrice > 0
        )
        .map((r) => ({
            symbol: r.symbol,
            price: r.currentPrice as number,
            changePercent: r.changePercent ?? 0,
        }));

    const handleClick = () => {
        if (payload.length === 0 || pending) return;
        startTransition(async () => {
            const res = await markWatchlistAsSeen(
                rows.map((r) => ({
                    symbol: r.symbol,
                    price: r.currentPrice,
                    week52High: r.week52High,
                    week52Low: r.week52Low,
                    sigmaPct: r.sigmaDailyPct,
                }))
            );
            if (res?.success) toast.success(`Marked ${payload.length} as reviewed`);
            else toast.error(res?.error ?? 'Could not mark as reviewed');
        });
    };

    return (
        <button
            onClick={handleClick}
            disabled={payload.length === 0 || pending}
            className="flex items-center gap-2 rounded-md border border-gray-700 px-3 py-2 text-sm text-gray-300 transition hover:border-yellow-500/50 hover:text-yellow-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
            <CheckCheck className="h-4 w-4" />
            {pending ? 'Saving…' : `Mark all reviewed (${payload.length})`}
        </button>
    );
}