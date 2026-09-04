import Link from 'next/link';

export default function StockNotFound() {
    return (
        <section className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
            <h2 className="text-xl font-semibold text-gray-200">Symbol not found</h2>
            <p className="max-w-md text-sm text-gray-500">
                We couldn&apos;t find market data for this symbol. It may be delisted,
                mistyped, or not covered by our data provider.
            </p>
            <Link
                href="/watchlist"
                className="rounded-md border border-gray-700 px-4 py-2 text-sm text-gray-300 transition hover:border-yellow-500/50 hover:text-yellow-400"
            >
                Back to watchlist
            </Link>
        </section>
    );
}