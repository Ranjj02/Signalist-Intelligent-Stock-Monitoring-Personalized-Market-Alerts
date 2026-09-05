
'use client';

import { useTransition } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { markWatchlistAsSeen } from '@/lib/actions/watchlist.actions';

/** Per-row "I've reviewed this one". */
export default function MarkSeenButton({
    symbol,
    price,
    week52High,
    week52Low,
    sigmaPct,
    disabled,
}: {
    symbol: string;
    price: number | null;
    week52High: number | null;
    week52Low: number | null;
    sigmaPct: number | null;
    disabled?: boolean;
}) {
    const [pending, startTransition] = useTransition();

    const unavailable =
        disabled ||
        typeof price !== 'number' ||
        price <= 0;

    const handleClick = (e: React.MouseEvent) => {
        // The parent row is a navigation target — don't follow it.
        e.stopPropagation();
        e.preventDefault();

        if (unavailable || pending) return;

        startTransition(async () => {
            const res = await markWatchlistAsSeen([
                {
                    symbol,
                    price,
                    week52High,
                    week52Low,
                    sigmaPct,
                },
            ]);

            if (res?.success) {
                toast.success(`${ symbol } marked as reviewed`);
            } else {
                toast.error(
                    res?.error ?? 'Could not mark as reviewed'
                );
            }
        });
    };

    return (
        <button
            onClick={handleClick}
            disabled={unavailable || pending}
            title={
                unavailable
                    ? 'No live price to record'
                    : `Mark ${ symbol } as reviewed at this price`
            }
            aria-label={`Mark ${ symbol } as reviewed`}
            className="rounded-md border border-gray-700 p-1.5 text-gray-400 transition hover:border-yellow-500/50 hover:text-yellow-400 disabled:cursor-not-allowed disabled:opacity-30"
        >
            <Check
                className={
                    pending
                        ? 'h-4 w-4 animate-pulse'
                        : 'h-4 w-4'
                }
            />
        </button>
    );
}

