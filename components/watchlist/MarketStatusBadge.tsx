import { getMarketStatus } from '@/lib/market/marketSession';
import { cn } from '@/lib/utils';

/**
 * Server component — reads the clock at render time, no API call, no client JS.
 */
export default function MarketStatusBadge() {
    const status = getMarketStatus();

    return (
        <div className="flex items-center gap-2" title={status.label}>
            <span
                className={cn(
                    'h-2 w-2 rounded-full',
                    status.state === 'open' ? 'bg-green-500 animate-pulse' : 'bg-gray-600'
                )}
            />
            <span className="text-xs text-gray-500">{status.label}</span>
        </div>
    );
}