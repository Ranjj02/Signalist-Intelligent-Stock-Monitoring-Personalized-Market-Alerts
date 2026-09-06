'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { applyPreset } from '@/lib/actions/comparison.actions';
import { PRESET_GROUPS } from '@/lib/market/presetGroups';

export default function PresetPicker({ groupKey }: { groupKey: string }) {
    const [pending, startTransition] = useTransition();
    const router = useRouter();

    const apply = (presetId: string) => {
        if (pending) return;

        startTransition(async () => {
            const res = await applyPreset(groupKey, presetId);
            if (res?.success) {
                toast.success(res.message ?? 'Loaded');
                router.refresh();
            } else {
                toast.error(res?.error ?? 'Could not load preset');
            }
        });
    };

    return (
        <div className="mt-6">
            <p className="mb-3 text-xs uppercase tracking-wide text-gray-500">
                Or start with a peer set
            </p>

            <div className="grid gap-2 sm:grid-cols-2">
                {PRESET_GROUPS.map((p) => (
                    <button
                        key={p.id}
                        onClick={() => apply(p.id)}
                        disabled={pending}
                        className="rounded-lg border border-gray-800 p-3 text-left transition hover:border-yellow-500/40 hover:bg-yellow-500/5 disabled:opacity-40"
                    >
                        <div className="flex items-baseline justify-between gap-2">
                            <span className="text-sm text-gray-200">{p.name}</span>
                            <span className="text-[11px] text-gray-600">
                                {p.symbols.map((s) => s.symbol).join(' · ')}
                            </span>
                        </div>
                        <p className="mt-1 text-[11px] text-gray-500">{p.rationale}</p>
                    </button>
                ))}
            </div>
        </div>
    );
}