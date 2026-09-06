import { searchStocks } from '@/lib/actions/finhub.actions';
import { getGroups, getGroupAnalysis } from '@/lib/actions/comparison.actions';
import { GROUP_KEYS } from '@/lib/market/groupKeys';
import GroupTabs from '@/components/compare/GroupTabs';
import PeerTable from '@/components/compare/PeerTable';
import AddToGroup from '@/components/compare/AddToGroup';
import PresetPicker from '@/components/compare/PresetPicker';
export default async function ComparePage({
    searchParams,
}: {
    searchParams: Promise<{ g?: string }>;
}) {
    const { g } = await searchParams;
    const requested = GROUP_KEYS.includes(g as never) ? (g as string) : 'wl1';

    // These two don't depend on the resolved group, so fetch them together.
    const groups = await getGroups();
    // No popular-symbols seed here: this page's API budget belongs to the peer
    // group. The search box populates as soon as the user types.
    const initialStocks: StockWithWatchlistStatus[] = [];

    // The requested group may have been deleted, or may never have existed.
    // Fall back to the first visible one rather than rendering a tab-less
    // empty state that the user can't navigate out of.
    const activeGroup =
        groups.find((x: { groupKey: string }) => x.groupKey === requested) ?? groups[0];
    const resolvedKey = activeGroup?.groupKey ?? 'wl1';

    // Only now do we know which group to analyse.
    const analysis = await getGroupAnalysis(resolvedKey);

    return (
        <section className="flex flex-col gap-6">
            <div>
                <h2 className="watchlist-title">Compare</h2>
                <p className="mt-1 max-w-2xl text-sm text-gray-500">
                    Your watchlist scores each stock against its own history. This page
                    scores it against its peers — so you can tell a company-specific move
                    from a sector-wide one.
                </p>
            </div>

            <GroupTabs groups={groups} active={resolvedKey} />

            <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-gray-400">
                    {activeGroup?.name} · {activeGroup?.symbols.length ?? 0} of 8
                </span>
                <AddToGroup groupKey={resolvedKey} initialStocks={initialStocks} />
            </div>

            {analysis ? (
                <PeerTable groupKey={resolvedKey} analysis={analysis} />
            ) : (
                    <div className="rounded-lg border border-dashed border-gray-800 p-8">
                        <div className="text-center">
                            <h3 className="text-gray-300">This group is empty</h3>
                            <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
                                Add two or more comparable stocks — banks with banks, airlines
                                with airlines. Comparison only means something between peers.
                            </p>
                        </div>

                        <PresetPicker groupKey={resolvedKey} />
                    </div>
            )}
        </section>
    );
}