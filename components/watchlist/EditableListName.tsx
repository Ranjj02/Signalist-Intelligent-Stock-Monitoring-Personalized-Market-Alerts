'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { setListName } from '@/lib/actions/preferences.actions';

export default function EditableListName({
    initial,
}: {
    initial: string;
}) {
    const [name, setName] = useState(initial);
    const [editing, setEditing] = useState(false);
    const [pending, startTransition] = useTransition();

    const commit = () => {
        setEditing(false);

        const clean = name.trim();

        if (!clean || clean === initial) {
            setName(initial);
            return;
        }

        startTransition(async () => {
            const res = await setListName(clean);

            if (!res?.success) {
                setName(initial);
                toast.error(res?.error ?? 'Could not rename');
            }
        });
    };

    if (editing) {
        return (
            <input
                autoFocus
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                        commit();
                    }

                    if (e.key === 'Escape') {
                        setName(initial);
                        setEditing(false);
                    }
                }}
                className="watchlist-title border-b border-yellow-500/50 bg-transparent outline-none"
            />
        );
    }

    return (
        <h2
            onClick={() => setEditing(true)}
            title="Click to rename"
            className={`watchlist-title cursor-text ${pending ? 'opacity-60' : ''
                }`}
        >
            {name}
        </h2>
    );
}