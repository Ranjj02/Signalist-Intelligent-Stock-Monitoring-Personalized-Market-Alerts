'use client';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChevronDown } from 'lucide-react';
import type { WatchlistRow } from '@/lib/market/rowTypes';

/**
 * 52-week range as a popover rather than two columns.
 *
 * The raw levels are static — they don't answer "what changed". What's useful
 * is WHERE in the range the price currently sits, so the trigger shows that
 * position and the detail is one click away.
 */
export default function RangePopover({ item }: { item: WatchlistRow }) {
    const { week52High, week52Low, currentPrice } = item;

    const hasRange =
        typeof week52High === 'number' &&
        typeof week52Low === 'number' &&
        typeof currentPrice === 'number' &&
        week52High > week52Low;

    if (!hasRange) {
        return <span className="text-xs text-gray-600">—</span>;
    }

    // 0 = at the 52-week low, 100 = at the high.
    const pct = ((currentPrice - week52Low) / (week52High - week52Low)) * 100;
    const clamped = Math.min(100, Math.max(0, pct));

    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    onClick={(e) => e.stopPropagation()} // row is a nav target
                    className="flex items-center gap-1.5 rounded px-1.5 py-1 text-xs text-gray-400 transition hover:bg-gray-800/60 hover:text-gray-200"
                    title="52-week range — click for detail"
                >
                    <div className="flex flex-col items-start leading-tight">
                        <span className="tabular-nums text-green-500/80">
                            ${week52High.toFixed(2)}
                        </span>
                        <span className="tabular-nums text-red-500/80">
                            ${week52Low.toFixed(2)}
                        </span>
                    </div>
                    <ChevronDown className="h-3 w-3 opacity-50" />
                </button>
            </PopoverTrigger>

            <PopoverContent
                align="end"
                className="w-64 border-gray-800 bg-neutral-950 p-3"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="mb-2 text-xs uppercase tracking-wide text-gray-500">
                    52-week range
                </div>

                <div className="flex items-baseline justify-between text-sm">
                    <span className="text-red-400">${week52Low.toFixed(2)}</span>
                    <span className="text-gray-200">${currentPrice.toFixed(2)}</span>
                    <span className="text-green-400">${week52High.toFixed(2)}</span>
                </div>

                <div className="relative mt-2 h-1.5 rounded-full bg-gray-800">
                    <div
                        className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded-full bg-yellow-400"
                        style={{ left: `${clamped}%` }}
                    />
                </div>

                <div className="mt-3 flex flex-col gap-1 text-[11px] text-gray-500">
                    <div className="flex justify-between">
                        <span>Below the high</span>
                        <span className="tabular-nums text-gray-300">
                            {item.pctFrom52WHigh !== null
                                ? `${item.pctFrom52WHigh.toFixed(1)}%`
                                : '—'}
                        </span>
                    </div>
                    <div className="flex justify-between">
                        <span>Above the low</span>
                        <span className="tabular-nums text-gray-300">
                            {item.pctFrom52WLow !== null
                                ? `${item.pctFrom52WLow.toFixed(1)}%`
                                : '—'}
                        </span>
                    </div>
                </div>

                <p className="mt-3 text-[11px] leading-relaxed text-gray-600">
                    Flagged as a signal only within 2% of either end, or when a new
                    extreme is set while you&apos;re away.
                </p>
            </PopoverContent>
        </Popover>
    );
}