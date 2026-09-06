/**
 * Runs an async mapper over items with a hard ceiling on how many are in
 * flight at once.
 *
 * Promise.all fires everything simultaneously. Finnhub's free tier throttles
 * bursts as well as sustained rate, so a 4-symbol group (12 calls) can 429
 * even though it's well inside the per-minute allowance. Four at a time is
 * slower by a few hundred milliseconds and far more reliable.
 *
 * Order is preserved — results are written back by index, not push order.
 */
export async function mapWithConcurrency<T, R>(
    items: T[],
    limit: number,
    mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
    const results = new Array<R>(items.length);
    let cursor = 0;

    const worker = async () => {
        while (cursor < items.length) {
            const i = cursor++;
            results[i] = await mapper(items[i], i);
        }
    };

    await Promise.all(
        Array.from({ length: Math.min(limit, items.length) }, worker)
    );

    return results;
}