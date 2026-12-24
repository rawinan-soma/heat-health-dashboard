/**
 * What the TMD and the WeatherAPI clients share: one GET request for JSON, why it failed, and the
 * reading of a body nobody has checked yet. No message built here quotes the URL, a header or the
 * provider's text, which could hold the token or the key.
 */

export type RequestProblem =
	/** The provider refused the token or key, so every other request would fail too. */
	| { kind: 'unauthorized'; message: string }
	/** HTTP 429. `retryAfterMs` is null when the provider does not say how long to wait. */
	| { kind: 'rate-limited'; retryAfterMs: number | null; message: string }
	/** Not sent, because it could not start before the caller's deadline. */
	| { kind: 'not-sent'; message: string }
	| { kind: 'failed'; message: string };

export type BodyAnswer = { kind: 'body'; body: unknown } | RequestProblem;

export const NOT_SENT: RequestProblem = {
	kind: 'not-sent',
	message: 'not sent, it could not start before the deadline'
};

/** Sends one request. `problemOf` says what an answer other than 2xx means. */
export async function getJson(
	url: URL,
	options: {
		headers?: Record<string, string>;
		timeoutMs: number;
		problemOf: (response: Response) => RequestProblem | Promise<RequestProblem>;
	}
): Promise<BodyAnswer> {
	const { headers, timeoutMs, problemOf } = options;
	const signal = AbortSignal.timeout(timeoutMs);
	try {
		const response = await fetch(url, {
			headers: { accept: 'application/json', ...headers },
			// A followed redirect would be a request the rate limiter does not count.
			redirect: 'manual',
			signal
		});
		if (response.ok) return { kind: 'body', body: parseJson(await response.text()) };
		const problem = await problemOf(response);
		if (!response.bodyUsed) await response.body?.cancel();
		return problem;
	} catch (error) {
		const message = signal.aborted
			? `request timed out after ${timeoutMs} ms`
			: `request failed: ${networkReason(error)}`;
		return { kind: 'failed', message };
	}
}

/** Why a request got no answer, without its URL or headers. */
function networkReason(error: unknown): string {
	const cause =
		error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
	if (typeof cause?.code === 'string') return cause.code;
	return error instanceof Error ? error.name : 'unknown error';
}

/** Retry-After in milliseconds when it is whole seconds, else null. It may also be an HTTP-date. */
export function retryAfterMs(response: Response): number | null {
	const header = response.headers.get('retry-after');
	if (header === null || !/^\d+$/.test(header.trim())) return null;
	return Number(header.trim()) * 1000;
}

export const malformed = (what: string): RequestProblem => ({
	kind: 'failed',
	message: `malformed response: ${what}`
});

export function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export const isNumber = (value: unknown): value is number => Number.isFinite(value);

const isWithin = (value: unknown, min: number, max: number): value is number =>
	isNumber(value) && value >= min && value <= max;

/** False for a number no weather has. One such number would otherwise set a day's highest value. */
export const isTempC = (value: unknown): value is number => isWithin(value, -50, 60);
export const isHumidity = (value: unknown): value is number => isWithin(value, 0, 100);

export function field(value: unknown, name: string): unknown {
	return typeof value === 'object' && value !== null
		? (value as Record<string, unknown>)[name]
		: undefined;
}
