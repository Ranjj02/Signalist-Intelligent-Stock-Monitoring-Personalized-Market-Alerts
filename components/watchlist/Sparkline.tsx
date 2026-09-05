'use client';

/**
 * Inline SVG sparkline. No charting library — pulling in Recharts for a 48px
 * graphic would add ~90KB to render five points.
 *
 * Colour follows direction; flat renders grey so a neutral day reads as neutral
 * rather than accidentally green.
 */
export default function Sparkline({
    points,
    changePercent,
    width = 56,
    height = 20,
}: {
    points: number[];
    changePercent: number | null;
    width?: number;
    height?: number;
}) {
    if (!points || points.length < 2) {
        return (
            <svg width={width} height={height} aria-hidden="true">
                <line
                    x1={0}
                    y1={height / 2}
                    x2={width}
                    y2={height / 2}
                    stroke="currentColor"
                    strokeWidth={1}
                    className="text-gray-700"
                />
            </svg>
        );
    }

    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = max - min || 1; // avoid divide-by-zero on a perfectly flat day
    const pad = 2;

    const coords = points.map((p, i) => {
        const x = (i / (points.length - 1)) * (width - pad * 2) + pad;
        const y = height - pad - ((p - min) / span) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const dir =
        typeof changePercent !== 'number' || !Number.isFinite(changePercent)
            ? 'flat'
            : changePercent > 0.05
                ? 'up'
                : changePercent < -0.05
                    ? 'down'
                    : 'flat';

    const stroke =
        dir === 'up' ? '#22c55e' : dir === 'down' ? '#ef4444' : '#6b7280';

    const [lastX, lastY] = coords[coords.length - 1].split(',');

    return (
        <svg
            width={width}
            height={height}
            role="img"
            aria-label={`Intraday shape, ${dir === 'flat' ? 'little changed' : dir}`}
            className="overflow-visible"
        >
            <polyline
                points={coords.join(' ')}
                fill="none"
                stroke={stroke}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle cx={lastX} cy={lastY} r={2} fill={stroke} />
        </svg>
    );
}