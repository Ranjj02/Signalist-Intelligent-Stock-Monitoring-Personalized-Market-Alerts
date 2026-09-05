// import { Star } from 'lucide-react';
// import { searchStocks } from '@/lib/actions/finhub.actions';
// import SearchCommand from '@/components/SearchCommand';
// import { getWatchlistWithData } from '@/lib/actions/watchlist.actions';
// import { WatchlistTable } from '@/components/WatchlistTable';

// const Watchlist = async () => {
//     const watchlist = []; // We'll get the actual watchlist items later
//     const initialStocks = await searchStocks();

//     // Empty state
//     if (watchlist.length === 0) {
//         return (
//             <section className="flex watchlist-empty-container">
//                 <div className="watchlist-empty">
//                     <Star className="watchlist-star" />
//                     <h2 className="empty-title">Your watchlist is empty</h2>
//                     <p className="empty-description">
//                         Start building your watchlist by searching for stocks and clicking the star icon to add them.
//                     </p>
//                 </div>
//                 <SearchCommand initialStocks={initialStocks} />
//             </section>
//         );
//     }

//     return (
//         <section className="watchlist">
//             <div className="flex flex-col gap-6">
//                 <div className="flex items-center justify-between">
//                     <h2 className="watchlist-title">Watchlist</h2>
//                     <SearchCommand initialStocks={initialStocks} />
//                 </div>
//                 {/* WatchlistTable */}
//             </div>
//         </section>
//     );
// };

// export default Watchlist;

import { Star } from 'lucide-react';
import { searchStocks } from '@/lib/actions/finhub.actions';
import SearchCommand from '@/components/SearchCommand';
import { getWatchlistWithData } from '@/lib/actions/watchlist.actions';
import { WatchlistTable } from '@/components/WatchlistTable';
import MarkAllSeenButton from '@/components/watchlist/MarkAllSeenButton';
import type { WatchlistRow } from '@/lib/market/rowTypes';
import SensitivityToggle from '@/components/watchlist/SensitivityToggle';
import MarketStatusBadge from '@/components/watchlist/MarketStatusBadge';
import { getSensitivity } from '@/lib/actions/preferences.actions';
import EditableListName from '@/components/watchlist/EditableListName';
import { getListName } from '@/lib/actions/preferences.actions';
const Watchlist = async () => {
    // These don't depend on each other — don't await them in sequence.
    const [watchlist, initialStocks, sensitivity, listName] = await Promise.all([
        getWatchlistWithData(),
        searchStocks(),
        getSensitivity(),
        getListName(),
    ]);
    const needsAttention = (watchlist as WatchlistRow[]).filter(
        (r) => r.level === 'attention'
    ).length;

    // Empty state
    if (watchlist.length === 0) {
        return (
            <section className="flex watchlist-empty-container">
                <div className="watchlist-empty">
                    <Star className="watchlist-star" />
                    <h2 className="empty-title">Your watchlist is empty</h2>
                    <p className="empty-description">
                        Start building your watchlist by searching for stocks and clicking the star icon to add them.
                    </p>
                </div>
                <SearchCommand initialStocks={initialStocks} />
            </section>
        );
    }

    return (
        <section className="watchlist">
            <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between">
                    <div className="flex flex-col gap-1">
                        <EditableListName initial={listName} />
                        <p className="text-sm text-gray-500">
                            {needsAttention > 0
                                ? `${needsAttention} of ${watchlist.length} moved well beyond normal since you last checked.`
                                : `Nothing unusual across ${watchlist.length} ${watchlist.length === 1 ? 'symbol' : 'symbols'}.`}
                        </p>
                        <MarketStatusBadge />
                    </div>
                    <div className="flex items-center gap-3">
                        <SensitivityToggle current={sensitivity} />
                        <MarkAllSeenButton rows={watchlist} />
                        <SearchCommand initialStocks={initialStocks} />
                    </div>
                </div>
                <WatchlistTable watchlist={watchlist} />
            </div>
        </section>
    );
};

export default Watchlist;