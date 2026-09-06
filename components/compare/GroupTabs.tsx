'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import EditableTabName from './EditableTabName';
import AddGroupButton from './AddGroupButton';
import { GROUP_KEYS } from '@/lib/market/groupKeys';

/**
 * Tab state lives in the URL, not React state. That makes a group linkable,
 * survives a refresh, and lets the server component fetch only the active
 * group's data instead of all of them.
 */
export default function GroupTabs({
    groups,
    active,
}: {
    groups: { groupKey: string; name: string; symbols: unknown[] }[];
    active: string;
}) {
    const router = useRouter();
    const params = useSearchParams();

    const select = (key: string) => {
        const next = new URLSearchParams(params.toString());
        next.set('g', key);
        router.push(`/compare?${next.toString()}`);
    };

    return (
        <div className="flex flex-wrap items-center gap-1 border-b border-gray-800 pb-2">
            {groups.map((g) => (
                <EditableTabName
                    key={g.groupKey}
                    groupKey={g.groupKey}
                    name={g.name}
                    count={g.symbols.length}
                    isActive={g.groupKey === active}
                    onSelect={() => select(g.groupKey)}
                />
            ))}
            <AddGroupButton atLimit={groups.length >= GROUP_KEYS.length} />
        </div>
    );
}