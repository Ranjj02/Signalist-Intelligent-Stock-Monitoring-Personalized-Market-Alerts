/**
 * Short-TTL, symbol-keyed quote cache.
 *
 * WHY symbol-keyed, not user-keyed: two users watching AAPL should cost one
 * upstream call, not two. This turns the scaling factor from
 * (users x symbols) into (unique symbols).
 *
 * WHY in-flight de-duplication: without it, ten concurrent requests for a cold
 * symbol all miss the cache and all call upstream. We cache the PROMISE, so
 * they share one call.
 *
 * SCOPE LIMIT (stated honestly): per-process memory. Does not survive restart;
 * each serverless instance holds its own copy. Redis is the production answer
 * and this interface is deliberately small enough to swap.
 */

type CacheEntry<T> = {
    value?: T;
    promise?: Promise<T>;
    storedAt: number;
    /** Last successful value, kept past TTL as a degraded fallback. */
    lastGood?: T;
    lastGoodAt?: number;
};

const store = new Map<string, CacheEntry<unknown>>();

/** Quotes move constantly; 15s is fresh enough to feel live, long enough to help. */
export const QUOTE_TTL_MS = 15_000;
/** How long a stale value may still be served when upstream is down. */
export const STALE_FALLBACK_MS = 10 * 60_000;

export type Freshness = 'live' | 'cached' | 'stale' | 'unavailable';

export type CachedResult<T> = {
    value: T;
    freshness: Freshness;
    ageMs: number;
};

/** Prevents unbounded growth if a user churns through many symbols. */
function evictExpired(now: number) {
    if (store.size < 500) return;
    for (const [key, entry] of store) {
        const ref = entry.lastGoodAt ?? entry.storedAt;
        if (now - ref > STALE_FALLBACK_MS) store.delete(key);
    }
}

export async function getCached<T>(
    key: string,
    loader: () => Promise<T>,
    ttlMs: number = QUOTE_TTL_MS
): Promise<CachedResult<T>> {
    const now = Date.now();
    evictExpired(now);

    const entry = (store.get(key) as CacheEntry<T> | undefined) ?? {
        storedAt: 0,
    };

    // Fresh hit.
    if (entry.value !== undefined && now - entry.storedAt < ttlMs) {
        return { value: entry.value, freshness: 'cached', ageMs: now - entry.storedAt };
    }

    // A load is already in flight — join it instead of starting a second one.
    if (entry.promise) {
        try {
            const value = await entry.promise;
            return { value, freshness: 'cached', ageMs: Date.now() - entry.storedAt };
        } catch {
            // Fall through to the fallback logic below.
        }
    }

    const promise = loader();
    store.set(key, { ...entry, promise, storedAt: now });

    try {
        const value = await promise;
        store.set(key, {
            value,
            storedAt: Date.now(),
            lastGood: value,
            lastGoodAt: Date.now(),
        });
        return { value, freshness: 'live', ageMs: 0 };
    } catch (err) {
        // Upstream failed. Serve the last good value if it is recent enough —
        // a slightly old price is far more useful than an empty row.
        const fallbackAge = entry.lastGoodAt ? Date.now() - entry.lastGoodAt : Infinity;

        if (entry.lastGood !== undefined && fallbackAge < STALE_FALLBACK_MS) {
            store.set(key, {
                ...entry,
                promise: undefined,
                storedAt: entry.storedAt,
            });
            return { value: entry.lastGood, freshness: 'stale', ageMs: fallbackAge };
        }

        store.delete(key);
        throw err;
    }
}

/** Test/demo helper — lets you prove the cache is doing something. */
export function __clearQuoteCache() {
    store.clear();
}