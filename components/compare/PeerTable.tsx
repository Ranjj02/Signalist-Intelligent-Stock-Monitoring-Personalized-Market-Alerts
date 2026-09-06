'use client';

import { useTransition } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { removeFromGroup } from '@/lib/actions/comparison.actions';
import { cn } from '@/lib/utils';
import type { GroupAnalysis, Divergence, PeerVerdict } from '@/lib/market/peerComparison';

type DivergenceMeta = {
    label: string;
    text: string;
    border: string;
};

const DIVERGENCE_META: Record<Divergence, DivergenceMeta> = {
    outperforming: {
        label: 'Outperforming peers',
        text: 'text-green-400',
        border: 'border-green-500/30',
    },
    underperforming: {
        label: 'Lagging peers',
        text: 'text-red-400',
        border: 'border-red-500/30',
    },
    inline: {
        label: 'Moving with peers',
        text: 'text-gray-400',
        border: 'border-gray-800',
    },
    unknown: {
        label: 'No comparison',
        text: 'text-gray-600',
        border: 'border-gray-800',
    },
};

export default function PeerTable({
    groupKey,
    analysis,
}: {
    groupKey: string;
    analysis: GroupAnalysis;
}) {
    const [pending, startTransition] = useTransition();

    const remove = (symbol: string) => {
        startTransition(async () => {
            const res = await removeFromGroup(groupKey, symbol);
            if (!res?.success) toast.error(res?.error ?? 'Could not remove');
        });
    };

    return (
        <div className="flex flex-col gap-4">
            {/* The verdict for the whole group — the point of this page */}
            <div className="rounded-lg border border-gray-800 bg-neutral-900/40 p-4">
                <div className="mb-1 text-xs uppercase tracking-wide text-gray-500">
                    Group read
                </div>
                <p className="text-sm text-gray-200">{analysis.headline}</p>
                <p className="mt-2 text-[11px] text-gray-500">
                    Each stock is measured against the group median, not its own history.
                    A stock moving with its peers is telling you about the sector; one
                    diverging is telling you about itself.
                </p>
            </div>

            <div className="flex flex-col gap-2">
                {analysis.members.map((m: PeerVerdict) => {
                    const meta = DIVERGENCE_META[m.divergence];
                    const dead = m.dataStatus !== 'live';

                    return (
                        <div
                            key={m.symbol}
                            className={cn(
                                'rounded-lg border p-4 transition',
                                meta.border,
                                dead && 'opacity-60',
                                pending && 'opacity-50'
                            )}
                        >
                            <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline gap-2">
                                        <span className="font-medium text-gray-100">
                                            {m.symbol}
                                        </span>
                                        <span className="truncate text-xs text-gray-500">
                                            {m.company}
                                        </span>
                                    </div>

                                    <div className={cn('mt-1 text-xs', meta.text)}>
                                        {meta.label}
                                        {m.relativePct !== null && (
                                            <span className="ml-2 tabular-nums text-gray-500">
                                                {m.relativePct >= 0 ? '+' : ''}
                                                {m.relativePct.toFixed(2)}% vs peers
                                            </span>
                                        )}
                                    </div>

                                    <p className="mt-2 text-xs leading-relaxed text-gray-400">
                                        {m.explanation}
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-3">
                                    <div className="text-right">
                                        <div className="text-sm text-gray-200">
                                            {m.priceFormatted}
                                        </div>
                                        <div
                                            className={cn(
                                                'text-xs tabular-nums',
                                                typeof m.changePercent !== 'number'
                                                    ? 'text-gray-500'
                                                    : m.changePercent > 0
                                                        ? 'text-green-500'
                                                        : m.changePercent < 0
                                                            ? 'text-red-500'
                                                            : 'text-gray-400'
                                            )}
                                        >
                                            {typeof m.changePercent === 'number'
                                                ? `${m.changePercent >= 0 ? '+' : ''}${m.changePercent.toFixed(2)}%`
                                                : '—'}
                                        </div>
                                    </div>

                                    <button
                                        onClick={() => remove(m.symbol)}
                                        disabled={pending}
                                        title={`Remove ${m.symbol} from this group`}
                                        aria-label={`Remove ${m.symbol} from this group`}
                                        className="flex shrink-0 items-center gap-1.5 rounded-md border border-gray-700 px-2.5 py-1.5 text-xs text-gray-400 transition hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                        <span>Remove</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}