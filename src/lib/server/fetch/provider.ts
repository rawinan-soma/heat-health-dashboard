/** What the HTTP clients of the forecast providers share. */

export type Coordinates = { lat: number; lon: number };

/** Why a request got no answer, without its URL or headers. */
export function networkReason(error: unknown): string {
	const cause =
		error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
	if (typeof cause?.code === 'string') return cause.code;
	return error instanceof Error ? error.name : 'unknown error';
}

/**
 * Retry-After in milliseconds when it is whole seconds, else null. The header may also be an
 * HTTP-date. Which form WeatherAPI or TMD sends is not verified against the real APIs.
 */
export function retryAfterMs(header: string | null): number | null {
	if (header === null || !/^\d+$/.test(header.trim())) return null;
	return Number(header.trim()) * 1000;
}
