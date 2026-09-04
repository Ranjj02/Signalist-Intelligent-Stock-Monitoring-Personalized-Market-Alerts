export default function WatchlistLoading() {
    return (
        <section className="watchlist">
            <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between">
                    <div className="flex flex-col gap-2">
                        <div className="h-7 w-40 animate-pulse rounded bg-gray-800" />
                        <div className="h-4 w-64 animate-pulse rounded bg-gray-800/60" />
                    </div>
                    <div className="h-10 w-48 animate-pulse rounded bg-gray-800" />
                </div>

                <div className="flex flex-col gap-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div
                            key={i}
                            className="h-14 animate-pulse rounded bg-gray-800/40"
                            style={{ animationDelay: `${i * 60}ms` }}
                        />
                    ))}
                </div>
            </div>
        </section>
    );
}