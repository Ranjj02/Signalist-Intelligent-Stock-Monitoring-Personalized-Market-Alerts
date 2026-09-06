'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { renameGroup, deleteGroup } from '@/lib/actions/comparison.actions';
import { cn } from '@/lib/utils';

/**
 * A tab that renames itself on a second click (once already active).
 *
 * First click selects the tab — renaming a group you can't see would be
 * confusing. Only the active tab enters edit mode, and only the active tab
 * shows a delete control, so switching tabs can't destroy anything.
 */
export default function EditableTabName({
    groupKey,
    name,
    count,
    isActive,
    onSelect,
}: {
    groupKey: string;
    name: string;
    count: number;
    isActive: boolean;
    onSelect: () => void;
}) {
    const [value, setValue] = useState(name);
    const [editing, setEditing] = useState(false);
    const [pending, startTransition] = useTransition();
    const router = useRouter();

    const commit = () => {
        setEditing(false);
        const clean = value.trim();

        if (!clean || clean === name) {
            setValue(name); // empty or unchanged — revert
            return;
        }

        startTransition(async () => {
            const res = await renameGroup(groupKey, clean);
            if (!res?.success) {
                setValue(name); // roll back
                toast.error(res?.error ?? 'Could not rename');
            } else {
                // revalidatePath doesn't reliably refresh a route with search
                // params, so re-fetch the server component explicitly.
                router.refresh();
            }
        });
    };

    const remove = (e: React.MouseEvent) => {
        e.stopPropagation(); // don't trigger select/rename on the parent
        if (pending) return;

        // Only confirm when there's something to lose.
        if (count > 0 && !confirm(`Delete "${value}" and its ${count} symbols?`)) {
            return;
        }

        startTransition(async () => {
            const res = await deleteGroup(groupKey);
            if (res?.success) {
                router.push('/compare'); // the current tab is gone — reset
                router.refresh();
            } else {
                toast.error(res?.error ?? 'Could not delete group');
            }
        });
    };

    if (editing) {
        return (
            <input
                autoFocus
                value={value}
                maxLength={20}
                size={Math.max(value.length, 4)}
                onChange={(e) => setValue(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') commit();
                    if (e.key === 'Escape') {
                        setValue(name);
                        setEditing(false);
                    }
                }}
                className="rounded-t border-b-2 border-yellow-500 bg-yellow-500/10 px-4 py-2 text-sm text-yellow-400 outline-none"
            />
        );
    }

    return (
        <div
            className={cn(
                'group flex items-center rounded-t transition',
                isActive
                    ? 'bg-yellow-500/10 text-yellow-400'
                    : 'text-gray-500 hover:text-gray-300',
                pending && 'opacity-50'
            )}
        >
            <button
                onClick={() => (isActive ? setEditing(true) : onSelect())}
                onDoubleClick={() => setEditing(true)}
                title={isActive ? 'Click again to rename' : `Switch to ${value}`}
                className="py-2 pl-4 pr-2 text-sm"
            >
                {value}
                <span className="ml-2 text-[11px] text-gray-600">{count}</span>
            </button>

            {isActive && (
                <button
                    onClick={remove}
                    disabled={pending}
                    title={`Delete ${value}`}
                    aria-label={`Delete group ${value}`}
                    className="mr-2 rounded p-1 text-gray-600 opacity-0 transition hover:bg-red-500/15 hover:text-red-400 focus:opacity-100 group-hover:opacity-100"
                >
                    <X className="h-3 w-3" />
                </button>
            )}
        </div>
    );
}