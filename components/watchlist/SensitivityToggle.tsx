'use client';

import { useTransition, useState } from 'react';
import { toast } from 'sonner';
import { setSensitivity } from '@/lib/actions/preferences.actions';
import type { Sensitivity } from '@/database/models/preferences.model';
import { cn } from '@/lib/utils';

const OPTIONS: { value: Sensitivity; label: string; hint: string }[] = [
    { value: 'conservative', label: 'Low', hint: 'Only strong signals. Fewer, higher-conviction flags.' },
    { value: 'normal', label: 'Normal', hint: 'Balanced. Flags roughly 1.5σ moves.' },
    { value: 'aggressive', label: 'High', hint: 'Catches smaller deviations. More flags, more noise.' },
];

export default function SensitivityToggle({ current }: { current: Sensitivity }) {
    const [value, setValue] = useState<Sensitivity>(current);
    const [pending, startTransition] = useTransition();

    const pick = (next: Sensitivity) => {
        if (next === value || pending) return;
        const prev = value;
        setValue(next); // optimistic

        startTransition(async () => {
            const res = await setSensitivity(next);
            if (!res?.success) {
                setValue(prev); // roll back
                toast.error(res?.error ?? 'Could not update sensitivity');
            }
        });
    };

    return (
        <div className="flex items-center gap-1 rounded-md border border-gray-800 p-1">
            <span className="px-2 text-[11px] text-gray-500">Sensitivity</span>
            {OPTIONS.map((o) => (
                <button
                    key={o.value}
                    onClick={() => pick(o.value)}
                    disabled={pending}
                    title={o.hint}
                    className={cn(
                        'rounded px-2 py-1 text-xs transition',
                        value === o.value
                            ? 'bg-yellow-500/15 text-yellow-400'
                            : 'text-gray-500 hover:text-gray-300'
                    )}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}