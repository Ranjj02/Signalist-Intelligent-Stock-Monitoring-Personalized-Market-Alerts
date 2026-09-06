// 'use client';

// import {
//     Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
// } from '@/components/ui/table';
// import { WATCHLIST_TABLE_HEADER } from '@/lib/constants';
// import { Button } from '@/components/ui/button';
// import WatchlistButton from '@/components/WatchlistButton';
// import { useRouter } from 'next/navigation';
// import { cn, getChangeColorClass } from '@/lib/utils';

// type WatchlistRow = {
//     company: string;
//     symbol: string;
//     priceFormatted?: string;
//     changeFormatted?: string;
//     changePercent?: number;
//     marketCap?: string;
//     peRatio?: string;
// };

// export function WatchlistTable({ watchlist }: { watchlist: WatchlistRow[] }) {
//     const router = useRouter();

//     return (
//         <Table className='scrollbar-hide-default watchlist-table'>
//             <TableHeader>
//                 <TableRow className='table-header-row'>
//                     {WATCHLIST_TABLE_HEADER.map((label) => (
//                         <TableHead className='table-header' key={label}>
//                             {label}
//                         </TableHead>
//                     ))}
//                 </TableRow>
//             </TableHeader>

//             <TableBody>
//                 {watchlist.map((item, index) => (
//                     <TableRow
//                         key={item.symbol + index}
//                         className='table-row'
//                         onClick={() => router.push(`/stocks/${encodeURIComponent(item.symbol)}`)}
//                     >
//                         <TableCell className='pl-4 table-cell'>{item.company}</TableCell>
//                         <TableCell className='table-cell'>{item.symbol}</TableCell>
//                         <TableCell className='table-cell'>{item.priceFormatted || '—'}</TableCell>
//                         <TableCell className={cn('table-cell', getChangeColorClass(item.changePercent || 0))}>
//                             {item.changeFormatted || '—'}
//                         </TableCell>
//                         <TableCell className='table-cell'>{item.marketCap || '—'}</TableCell>
//                         <TableCell className='table-cell'>{item.peRatio || '—'}</TableCell>
//                         <TableCell>
//                             <Button className='add-alert'>Add Alert</Button>
//                         </TableCell>
//                         <TableCell>
//                             <WatchlistButton
//                                 symbol={item.symbol}
//                                 company={item.company}
//                                 isInWatchlist={true}
//                                 showTrashIcon={true}
//                                 type='icon'
//                             />
//                         </TableCell>
//                     </TableRow>
//                 ))}
//             </TableBody>
//         </Table>
//     );
// }

'use client';

import { Fragment, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import WatchlistButton from '@/components/WatchlistButton';
import MarkSeenButton from '@/components/watchlist/MarkSeenButton';
import Sparkline from '@/components/watchlist/Sparkline';
import RangePopover from '@/components/watchlist/RangePopover';
import WhyItMattersDialog from '@/components/watchlist/WhyItMattersDialog';
import { cn, getChangeColorClass } from '@/lib/utils';
import {
    LEVEL_META,
    LEVEL_ORDER,
    formatSeenAt,
    formatSignedPct,
    type WatchlistRow,
} from '@/lib/market/rowTypes';

// Order must match the cells below exactly, or every column is mislabelled.
const HEADERS = [
    'Company', 'Symbol', 'Price', 'Today',
    'Since last check', 'Attention', '52W', 'Why it matters', 'Seen', '',
];

export function WatchlistTable({ watchlist }: { watchlist: WatchlistRow[] }) {
    const router = useRouter();

    // Group by attention level, preserving the score sort applied server-side.
    const groups = useMemo(
        () =>
            LEVEL_ORDER.map((level) => ({
                level,
                meta: LEVEL_META[level],
                rows: watchlist.filter((r) => r.level === level),
            })).filter((g) => g.rows.length > 0),
        [watchlist]
    );

    return (
        <Table className="scrollbar-hide-default watchlist-table">
            <TableHeader>
                <TableRow className="table-header-row">
                    {HEADERS.map((label, i) => (
                        <TableHead className="table-header" key={`${label}-${i}`}>
                            {label}
                        </TableHead>
                    ))}
                </TableRow>
            </TableHeader>

            <TableBody>
                {groups.map((group) => (
                    <Fragment key={group.level}>
                        {/* Section divider */}
                        <TableRow className={cn('border-t', group.meta.border)}>
                            <TableCell colSpan={HEADERS.length} className="py-3">
                                <div className="flex items-center gap-2">
                                    <span className={cn('h-2 w-2 rounded-full', group.meta.dot)} />
                                    <span className={cn('text-sm font-semibold', group.meta.text)}>
                                        {group.meta.title}
                                    </span>
                                    <span className="text-xs text-gray-500">
                                        {group.rows.length} · {group.meta.blurb}
                                    </span>
                                </div>
                            </TableCell>
                        </TableRow>

                        {group.rows.map((item) => {
                            const dead = item.dataStatus !== 'live';
                            const delisted = item.dataStatus === 'delisted';

                            return (
                                <TableRow
                                    key={item.symbol}
                                    className={cn('table-row', dead && 'opacity-60')}
                                    onClick={() =>
                                        router.push(`/stocks/${encodeURIComponent(item.symbol)}`)
                                    }
                                >
                                    {/* 1. Company */}
                                    <TableCell className="pl-4 table-cell">
                                        {item.company}
                                    </TableCell>

                                    {/* 2. Symbol */}
                                    <TableCell className="table-cell">{item.symbol}</TableCell>

                                    {/* 3. Price */}
                                    <TableCell className="table-cell">
                                        <div className="flex flex-col">
                                            <span>{item.priceFormatted || '—'}</span>
                                            {dead && (
                                                <span
                                                    className={cn(
                                                        'text-[11px]',
                                                        delisted
                                                            ? 'text-red-400/80'
                                                            : 'text-amber-400/80'
                                                    )}
                                                    title={
                                                        delisted
                                                            ? 'This symbol is no longer covered by our data provider.'
                                                            : 'Live quote unavailable — this is the last price you saw.'
                                                    }
                                                >
                                                    {delisted ? 'delisted' : 'last known'}
                                                </span>
                                            )}
                                        </div>
                                    </TableCell>

                                    {/* 4. Today */}
                                    <TableCell
                                        className={cn(
                                            'table-cell',
                                            !dead && getChangeColorClass(item.changePercent ?? 0)
                                        )}
                                    >
                                        <div className="flex items-center gap-2">
                                            <span>{dead ? '—' : item.changeFormatted || '—'}</span>
                                            {!dead && (
                                                <Sparkline
                                                    points={item.sparkline}
                                                    changePercent={item.changePercent}
                                                />
                                            )}
                                        </div>
                                    </TableCell>

                                    {/* 5. Since last check */}
                                    <TableCell className="table-cell">
                                        {item.isNew ? (
                                            <span
                                                className="text-xs text-gray-500"
                                                title="No baseline yet. Mark it as reviewed to start tracking."
                                            >
                                                first view
                                            </span>
                                        ) : (
                                            <div className="flex flex-col">
                                                <span
                                                    className={cn(
                                                        getChangeColorClass(item.sinceLastSeenPct ?? 0)
                                                    )}
                                                >
                                                    {formatSignedPct(item.sinceLastSeenPct)}
                                                </span>
                                                <span className="text-[11px] text-gray-500">
                                                    since {formatSeenAt(item.lastSeenAt)} UTC
                                                </span>
                                            </div>
                                        )}
                                    </TableCell>

                                    {/* 6. Attention — makes the sort order visible */}
                                    <TableCell className="table-cell">
                                        <div className="flex items-center gap-2">
                                            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-gray-800">
                                                <div
                                                    className={cn(
                                                        'h-full rounded-full transition-all',
                                                        item.level === 'attention'
                                                            ? 'bg-amber-400'
                                                            : item.level === 'notable'
                                                                ? 'bg-sky-400'
                                                                : 'bg-gray-600'
                                                    )}
                                                    style={{ width: `${Math.max(item.score, 3)}%` }}
                                                />
                                            </div>
                                            <span
                                                className="text-xs tabular-nums text-gray-400"
                                                title={`${item.signals.length} signals fired`}
                                            >
                                                {item.score}
                                            </span>
                                        </div>
                                    </TableCell>

                                    {/* 7. 52W */}
                                    <TableCell className="table-cell">
                                        <RangePopover item={item} />
                                    </TableCell>

                                    {/* 8. Why it matters */}
                                    <TableCell className="table-cell max-w-[320px]">
                                        <div className="flex flex-col gap-1">
                                            <WhyItMattersDialog item={item} />
                                            {item.signals.length > 0 && (
                                                <div className="flex flex-wrap gap-1">
                                                    {item.signals.slice(0, 2).map((s) => (
                                                        <span
                                                            key={`${item.symbol}-${s.code}`}
                                                            title={s.detail}
                                                            className="rounded border border-gray-700 px-1.5 py-0.5 text-[10px] text-gray-400"
                                                        >
                                                            {s.label}
                                                        </span>
                                                    ))}
                                                    {item.confidence === 'low' && (
                                                        <span
                                                            title="No volatility history for this symbol — using a generic baseline, so treat this score as approximate."
                                                            className="rounded border border-gray-700 px-1.5 py-0.5 text-[10px] text-gray-500"
                                                        >
                                                            est. baseline
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </TableCell>

                                    {/* 9. Seen */}
                                    <TableCell>
                                        <MarkSeenButton
                                            symbol={item.symbol}
                                            price={item.currentPrice}
                                            week52High={item.week52High}
                                            week52Low={item.week52Low}
                                            sigmaPct={item.sigmaDailyPct}
                                            disabled={dead}
                                        />
                                    </TableCell>

                                    {/* 10. Remove */}
                                    <TableCell>
                                        <WatchlistButton
                                            symbol={item.symbol}
                                            company={item.company}
                                            isInWatchlist={true}
                                            showTrashIcon={true}
                                            type="icon"
                                        />
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </Fragment>
                ))}
            </TableBody>
        </Table>
    );
}