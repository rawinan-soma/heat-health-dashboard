/**
 * The WeatherAPI.com boundary. Responses are parsed here into a PointAnswer, so the fetch job never
 * sees the provider's JSON or HTTP. The key travels only in the request URL: no message built here
 * contains that URL.
 */

import { REQUEST_TIMEOUT_MS } from './policy.ts';

export type WeatherHour = {
	timeEpoch: number;
	tempC: number;
	humidity: number;
	/** The provider's own heat index: stored for comparison only, never shown or classified. */
	heatindexC: number;
};

export type Coordinates = { lat: number; lon: number };

/** What WeatherAPI answered for one Point: hourly values, forecast or history by the request. */
export type PointAnswer =
	| { kind: 'hours'; hours: WeatherHour[] }
	/** HTTP 429, code 2012. Not counted against the quota. */
	| { kind: 'rate-limited'; retryAfterMs: number | null; message: string }
	/** HTTP 403, code 2007: no more data until the quota resets. */
	| { kind: 'quota-exceeded'; message: string }
	| { kind: 'failed'; message: string };

export interface WeatherApi {
	/** The hourly forecast for `days` days starting today, as the provider counts days. */
	forecast(at: Coordinates, days: number): Promise<PointAnswer>;
	/**
	 * The recorded hours of `date` (YYYY-MM-DD, Asia/Bangkok), which WeatherAPI archives from its
	 * forecast just after midnight.
	 */
	history(at: Coordinates, date: string): Promise<PointAnswer>;
}

class MalformedResponse extends Error {}

/** WeatherAPI.com's own base URL. Only weatherApiFromEnv uses it, when WEATHERAPI_BASE_URL is unset. */
const WEATHERAPI_BASE_URL = 'https://api.weatherapi.com/v1';

/**
 * The client the fetch and smoke entries use: the key from WEATHERAPI_KEY, and the base URL from
 * WEATHERAPI_BASE_URL, which tests point at the fake, or else the real API.
 */
export function weatherApiFromEnv(
	env: Record<string, string | undefined> = process.env
): WeatherApi {
	const key = env.WEATHERAPI_KEY;
	if (!key) throw new Error('WEATHERAPI_KEY is not set');
	return createWeatherApi({ key, baseUrl: env.WEATHERAPI_BASE_URL || WEATHERAPI_BASE_URL });
}

/**
 * `baseUrl` has no default, so a test that forgets it cannot reach the real API: only
 * weatherApiFromEnv names the real host.
 */
export function createWeatherApi(options: {
	key: string;
	baseUrl: string;
	fetch?: typeof globalThis.fetch;
	timeoutMs?: number;
}): WeatherApi {
	const { key, baseUrl, fetch = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = options;
	const timedOut = { kind: 'failed', message: `request timed out after ${timeoutMs} ms` } as const;
	const ask = async (endpoint: string, params: Record<string, string>): Promise<PointAnswer> => {
		const url = new URL(`${baseUrl}/${endpoint}`);
		url.search = new URLSearchParams({ key, ...params }).toString();
		const signal = AbortSignal.timeout(timeoutMs);
		let response: Response;
		try {
			response = await fetch(url, { signal });
		} catch (error) {
			if (signal.aborted) return timedOut;
			return { kind: 'failed', message: `request failed: ${networkReason(error)}` };
		}
		let bodyTimedOut = false;
		const body: unknown = await response.json().catch(() => {
			bodyTimedOut = signal.aborted;
			return undefined;
		});
		if (bodyTimedOut) return timedOut;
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
			return { kind: 'hours', hours: parseHours(body) };
		} catch (error) {
			if (error instanceof MalformedResponse) return { kind: 'failed', message: error.message };
			throw error;
		}
	};
	return {
		forecast: (at, days) =>
			ask('forecast.json', {
				q: `${at.lat},${at.lon}`,
				days: String(days),
				aqi: 'no',
				alerts: 'no'
			}),
		history: (at, date) => ask('history.json', { q: `${at.lat},${at.lon}`, dt: date })
	};
}

/** Why a request got no answer, without its URL or headers. */
export function networkReason(error: unknown): string {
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

/** Forecast and history answers share one shape: `forecast.forecastday[].hour[]`. */
function parseHours(body: unknown): WeatherHour[] {
	const days = (body as { forecast?: { forecastday?: unknown } } | undefined)?.forecast
		?.forecastday;
	if (!Array.isArray(days)) throw new MalformedResponse('malformed response: no forecastday');
	const hours = days.flatMap((day: { hour?: unknown }) =>
		Array.isArray(day?.hour) ? day.hour.map(parseHour) : []
	);
	if (hours.length === 0) throw new MalformedResponse('malformed response: no hours');
	return hours;
}

function parseHour(hour: Record<string, unknown>): WeatherHour {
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
