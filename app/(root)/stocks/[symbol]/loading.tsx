export default function StockLoading() {
    return (
        <div className="flex min-h-screen p-4 md:p-6 lg:p-8">
            <section className="grid w-full grid-cols-1 gap-8 md:grid-cols-2">
                <div className="flex flex-col gap-6">
                    <div className="h-[170px] animate-pulse rounded bg-gray-800/40" />
                    <div className="h-[600px] animate-pulse rounded bg-gray-800/40" />
                </div>
                <div className="flex flex-col gap-6">
                    <div className="h-10 w-48 animate-pulse rounded bg-gray-800/40" />
                    <div className="h-[400px] animate-pulse rounded bg-gray-800/40" />
                    <div className="h-[440px] animate-pulse rounded bg-gray-800/40" />
                </div>
            </section>
        </div>
    );
}