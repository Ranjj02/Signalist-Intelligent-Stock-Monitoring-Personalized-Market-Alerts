'use client';

import { useEffect } from 'react';

export default function RootSectionError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('Route error boundary caught:', error);
    }, [error]);

    return (
        <section className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
            <h2 className="text-xl font-semibold text-gray-200">
                We couldn&apos;t load this view
            </h2>
            <p className="max-w-md text-sm text-gray-500">
                Market data comes from a third-party provider that occasionally rate-limits
                or times out. Your watchlist itself is safe — only the live prices failed.
            </p>
            <button
                onClick={reset}
                className="rounded-md border border-gray-700 px-4 py-2 text-sm text-gray-300 transition hover:border-yellow-500/50 hover:text-yellow-400"
            >
                Try again
            </button>
        </section>
    );
}