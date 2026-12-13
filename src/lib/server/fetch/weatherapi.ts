/**
 * The WeatherAPI.com boundary. Responses are parsed here into a PointAnswer, so the fetch job never
 * sees the provider's JSON or HTTP. The key travels only in the request URL: no message built here
 * contains that URL.
 */

export type ForecastHour = {
	timeEpoch: number;
	tempC: number;
	humidity: number;
	/** The provider's own heat index: stored for comparison only, never shown or classified. */
	heatindexC: number;
};

export type Coordinates = { lat: number; lon: number };

/** What WeatherAPI answered for one Point. */
export type PointAnswer =
	| { kind: 'forecast'; hours: ForecastHour[] }
	/** HTTP 429, code 2012. Not counted against the quota. */
	| { kind: 'rate-limited'; retryAfterMs: number | null; message: string }
	/** HTTP 403, code 2007: no more data until the quota resets. */
	| { kind: 'quota-exceeded'; message: string }
	| { kind: 'failed'; message: string };

export interface WeatherApi {
	/** The hourly forecast for `days` days starting today, as the provider counts days. */
	forecast(at: Coordinates, days: number): Promise<PointAnswer>;
}

class MalformedResponse extends Error {}

/**
 * `baseUrl` has no default, so a test that forgets it cannot reach the real API: only the fetch
 * entry names the real host.
 */
export function createWeatherApi(options: {
	key: string;
	baseUrl: string;
	fetch?: typeof globalThis.fetch;
}): WeatherApi {
	const { key, baseUrl, fetch = globalThis.fetch } = options;
	return {
		async forecast(at, days) {
			const url = new URL(`${baseUrl}/forecast.json`);
			url.search = new URLSearchParams({
				key,
				q: `${at.lat},${at.lon}`,
				days: String(days),
				aqi: 'no',
				alerts: 'no'
			}).toString();
			let response: Response;
			try {
				response = await fetch(url);
			} catch (error) {
				return { kind: 'failed', message: `request failed: ${networkReason(error)}` };
			}
			const body: unknown = await response.json().catch(() => undefined);
			if (!response.ok) {
				const { code, message: text } = providerError(body);
				const message = `HTTP ${response.status}${code === null ? '' : ` code ${code}`}${text ? `: ${text}` : ''}`;
				if (response.status === 429) {
					return {
						kind: 'rate-limited',
						retryAfterMs: retryAfterMs(response.headers.get('retry-after')),
						message
					};
				}
				if (response.status === 403 && code === 2007) return { kind: 'quota-exceeded', message };
				return { kind: 'failed', message };
			}
			try {
				return { kind: 'forecast', hours: parseForecastHours(body) };
			} catch (error) {
				if (error instanceof MalformedResponse) return { kind: 'failed', message: error.message };
				throw error;
			}
		}
	};
}

function networkReason(error: unknown): string {
	const cause =
		error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
	if (typeof cause?.code === 'string') return cause.code;
	return error instanceof Error ? error.name : 'unknown error';
}

function providerError(body: unknown): { code: number | null; message: string | null } {
	const error = (body as { error?: { code?: unknown; message?: unknown } } | undefined)?.error;
	return {
		code: typeof error?.code === 'number' ? error.code : null,
		message: typeof error?.message === 'string' ? error.message : null
	};
}

function parseForecastHours(body: unknown): ForecastHour[] {
	const days = (body as { forecast?: { forecastday?: unknown } } | undefined)?.forecast
		?.forecastday;
	if (!Array.isArray(days)) throw new MalformedResponse('malformed response: no forecast days');
	const hours = days.flatMap((day: { hour?: unknown }) =>
		Array.isArray(day?.hour) ? day.hour.map(parseHour) : []
	);
	if (hours.length === 0) throw new MalformedResponse('malformed response: no forecast hours');
	return hours;
}

function parseHour(hour: Record<string, unknown>): ForecastHour {
	const field = (name: string) => {
		const value = hour?.[name];
		if (typeof value !== 'number' || !Number.isFinite(value)) {
			throw new MalformedResponse(`malformed response: hour has no numeric ${name}`);
		}
		return value;
	};
	return {
		timeEpoch: field('time_epoch'),
		tempC: field('temp_c'),
		humidity: field('humidity'),
		heatindexC: field('heatindex_c')
	};
}

/**
 * Retry-After in milliseconds when it is whole seconds, else null (the job then waits
 * DEFAULT_RETRY_AFTER_MS). The header may also be an HTTP-date; which form WeatherAPI sends is not
 * verified against the real API.
 */
export function retryAfterMs(header: string | null): number | null {
	if (header === null || !/^\d+$/.test(header.trim())) return null;
	return Number(header.trim()) * 1000;
}
