'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { createGroup } from '@/lib/actions/comparison.actions';

export default function AddGroupButton({ atLimit }: { atLimit: boolean }) {
    const [pending, startTransition] = useTransition();
    const router = useRouter();

    const create = () => {
        if (pending || atLimit) return;

        startTransition(async () => {
            const res = await createGroup();
            if (res?.success && res.groupKey) {
                // Jump straight into the new group — creating one you then have
                // to go find is a pointless extra step.
                router.push(`/compare?g=${res.groupKey}`);
                router.refresh();
            } else {
                toast.error(res?.error ?? 'Could not create group');
            }
        });
    };

    return (
        <button
            onClick={create}
            disabled={pending || atLimit}
            title={atLimit ? 'Maximum groups reached' : 'Create a new group'}
            aria-label="Create a new group"
            className="flex items-center gap-1 rounded-t px-3 py-2 text-sm text-gray-500 transition hover:bg-gray-800/40 hover:text-yellow-400 disabled:cursor-not-allowed disabled:opacity-30"
        >
            <Plus className="h-4 w-4" />
        </button>
    );
}