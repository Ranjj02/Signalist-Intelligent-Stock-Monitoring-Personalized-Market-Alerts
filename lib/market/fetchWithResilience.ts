/**
 * Resilient JSON fetch for third-party market data.
 *
 * Finnhub is an unreliable dependency we do not control: it rate-limits, it
 * occasionally 5xxs, and it can hang. Every call goes through here.
 */

export type FetchFailureKind =
    | 'timeout'
    | 'rate_limited'
    | 'not_found'
    | 'unauthorized'
    | 'upstream_error'
    | 'network';

export class MarketDataError extends Error {
    kind: FetchFailureKind;
    status?: number;

    constructor(kind: FetchFailureKind, message: string, status?: number) {
        super(message);
        this.name = 'MarketDataError';
        this.kind = kind;
        this.status = status;
    }

    /** Retrying a 404 or 401 will never succeed — it only burns quota. */
    get isRetryable() {
        return (
            this.kind === 'timeout' ||
            this.kind === 'rate_limited' ||
            this.kind === 'upstream_error' ||
            this.kind === 'network'
        );
    }
}

const DEFAULT_TIMEOUT_MS = 6000;
const DEFAULT_RETRIES = 2;
const BASE_BACKOFF_MS = 400;

/**
 * Rate-limit circuit breaker.
 *
 * When the provider rate-limits us, every other in-flight symbol will hit the
 * same wall. Retrying each one independently spends the recovery window on
 * requests we already know will fail — ten symbols become thirty doomed calls.
 * One 429 trips a short circuit for everyone, so callers fail fast and degrade
 * to cached values instead.
 *
 * Retries help with transient failures. They actively hurt with rate limits,
 * because the constraint is shared rather than per-request.
 */
let rateLimitedUntil = 0;
const CIRCUIT_OPEN_MS = 5000;

function classify(status: number): FetchFailureKind {
    if (status === 429) return 'rate_limited';
    if (status === 401 || status === 403) return 'unauthorized';
    if (status === 404) return 'not_found';
    return 'upstream_error';
}

/**
 * Exponential backoff with jitter. Without jitter, concurrent callers that hit
 * the same rate limit all retry at the same instant and collide again.
 */
function backoffMs(attempt: number): number {
    const base = BASE_BACKOFF_MS * 2 ** attempt;
    return base + Math.random() * base * 0.5;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function resilientFetchJSON<T>(
    url: string,
    opts: {
        revalidateSeconds?: number;
        timeoutMs?: number;
        retries?: number;
        label?: string;
    } = {}
): Promise<T> {
    const {
        revalidateSeconds,
        timeoutMs = DEFAULT_TIMEOUT_MS,
        retries = DEFAULT_RETRIES,
        label = 'market-data',
    } = opts;

    // Fail fast if the provider recently rate-limited us. Checked once, before
    // the retry loop — adding to the pile only lengthens the recovery window.
    if (Date.now() < rateLimitedUntil) {
        throw new MarketDataError(
            'rate_limited',
            `${label}: rate limit circuit open, skipping`
        );
    }

    let lastError: MarketDataError = new MarketDataError('network', 'unknown');

    for (let attempt = 0; attempt <= retries; attempt++) {
        // A fresh controller per attempt — an aborted one cannot be reused.
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
            const init: RequestInit & { next?: { revalidate?: number } } = {
                signal: controller.signal,
                ...(revalidateSeconds
                    ? { cache: 'force-cache', next: { revalidate: revalidateSeconds } }
                    : { cache: 'no-store' }),
            };

            const res = await fetch(url, init);

            if (!res.ok) {
                throw new MarketDataError(
                    classify(res.status),
                    `${label}: upstream responded ${res.status}`,
                    res.status
                );
            }

            return (await res.json()) as T;
        } catch (err) {
            // Preserve an already-typed error rather than re-wrapping it —
            // double-wrapping loses `kind` and produces doubled labels.
            if (err instanceof MarketDataError) {
                lastError = err;
            } else if ((err as Error)?.name === 'AbortError') {
                lastError = new MarketDataError(
                    'timeout',
                    `${label}: timed out after ${timeoutMs}ms`
                );
            } else {
                lastError = new MarketDataError(
                    'network',
                    `${label}: ${(err as Error)?.message ?? 'network failure'}`
                );
            }

            // Trip the circuit AFTER classifying, so every other in-flight
            // symbol fails fast instead of discovering the same wall.
            if (lastError.kind === 'rate_limited') {
                rateLimitedUntil = Date.now() + CIRCUIT_OPEN_MS;
            }

            const canRetry = lastError.isRetryable && attempt < retries;
            if (!canRetry) break;

            await sleep(backoffMs(attempt));
        } finally {
            clearTimeout(timer);
        }
    }

    throw lastError;
}

/** Test/demo helper — lets you reset the breaker without restarting. */
export function __resetRateLimitCircuit() {
    rateLimitedUntil = 0;
}