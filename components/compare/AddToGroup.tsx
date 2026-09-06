'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { addToGroup } from '@/lib/actions/comparison.actions';
import { searchStocks } from '@/lib/actions/finhub.actions';
import { useDebounce } from '@/hooks/useDebounce';

export default function AddToGroup({
    groupKey,
    initialStocks,
}: {
    groupKey: string;
    initialStocks: StockWithWatchlistStatus[];
}) {
    const [open, setOpen] = useState(false);
    const [term, setTerm] = useState('');
    const [results, setResults] = useState(initialStocks);
    const [pending, startTransition] = useTransition();

    const run = async () => {
        if (!term.trim()) return setResults(initialStocks);
        try {
            setResults(await searchStocks(term.trim()));
        } catch {
            setResults([]);
        }
    };
    const debounced = useDebounce(run, 300);

    const add = (symbol: string, company: string) => {
        startTransition(async () => {
            const res = await addToGroup(groupKey, symbol, company);
            if (res?.success) {
                toast.success(`${symbol} added`);
                setOpen(false);
                setTerm('');
            } else {
                toast.error(res?.error ?? 'Could not add');
            }
        });
    };

    if (!open) {
        return (
            <button
                onClick={() => setOpen(true)}
                className="flex items-center gap-2 rounded-md border border-gray-700 px-3 py-2 text-sm text-gray-300 transition hover:border-yellow-500/50 hover:text-yellow-400"
            >
                <Plus className="h-4 w-4" /> Add to group
            </button>
        );
    }

    return (
        <div className="relative">
            <input
                autoFocus
                value={term}
                placeholder="Search stocks…"
                onChange={(e) => {
                    setTerm(e.target.value);
                    debounced();
                }}
                onBlur={() => setTimeout(() => setOpen(false), 200)}
                className="w-64 rounded-md border border-gray-700 bg-neutral-900 px-3 py-2 text-sm text-gray-200 outline-none focus:border-yellow-500/50"
            />
            <div className="absolute right-0 z-20 mt-1 max-h-72 w-80 overflow-y-auto rounded-md border border-gray-800 bg-neutral-950 shadow-xl">
                {results.length === 0 ? (
                    <div className="p-4 text-sm text-gray-500">No results</div>
                ) : (
                    results.slice(0, 10).map((s) => (
                        <button
                            key={s.symbol}
                            disabled={pending}
                            onMouseDown={(e) => e.preventDefault()} // beat onBlur
                            onClick={() => add(s.symbol, s.name)}
                            className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-neutral-900"
                        >
                            <span className="truncate text-sm text-gray-300">{s.name}</span>
                            <span className="shrink-0 text-xs text-gray-500">{s.symbol}</span>
                        </button>
                    ))
                )}
            </div>
        </div>
    );
}