'use client';

import { useTransition } from 'react';
import { CheckCheck } from 'lucide-react';
import { toast } from 'sonner';
import { markWatchlistAsSeen, undoMarkAsSeen } from '@/lib/actions/watchlist.actions';
import { useRouter } from 'next/navigation'; 
import type { WatchlistRow } from '@/lib/market/rowTypes';

/**
 * Bulk "I've reviewed everything". Sends only rows with a live price — marking
 * a symbol as seen when we never showed a real number would corrupt the
 * baseline every future delta is measured against.
 */
export default function MarkAllSeenButton({ rows }: { rows: WatchlistRow[] }) {
    const [pending, startTransition] = useTransition();
    const router = useRouter();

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
            week52High: r.week52High,
            week52Low: r.week52Low,
            sigmaPct: r.sigmaDailyPct,
        }));

    const handleClick = () => {
        if (payload.length === 0 || pending) return;

        startTransition(async () => {
            const res = await markWatchlistAsSeen(payload);

            if (!res?.success) {
                toast.error(res?.error ?? 'Could not mark as reviewed');
                return;
            }

            // Bulk mark destroys every delta on the page. Offer the way back
            // immediately rather than making the user find one later.
            toast.success(`Marked ${payload.length} as reviewed`, {
                duration: 10000,
                action: {
                    label: 'Undo',
                    onClick: () => {
                        startTransition(async () => {
                            const undo = await undoMarkAsSeen(
                                res.undoable ?? payload.map((p) => p.symbol)
                            );
                            if (undo?.success) {
                                toast.success('Baselines restored');
                                router.refresh();
                            } else {
                                toast.error(undo?.error ?? 'Could not undo');
                            }
                        });
                    },
                },
            });

            router.refresh();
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