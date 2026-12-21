/**
 * The TMD Weather Forecast API boundary (กรมอุตุนิยมวิทยา), hourly forecasts by coordinates. Answers
 * are parsed here, so no caller sees TMD's JSON or HTTP. The token travels only in the Authorization
 * header. No message built here quotes TMD's error text, which could echo the token.
 */

import { addDays, dateBkk } from '../bangkok-time.ts';
import type { Clock } from '../clock.ts';
import { REQUEST_TIMEOUT_MS } from './hourly-policy.ts';
import { createRateLimiter } from './rate-limit.ts';

export type Coordinates = { lat: number; lon: number };

export type TmdHour = { timeEpoch: number; tempC: number; humidity: number };

/** The first and last hour TMD has a forecast for, the same for every Point. */
export type AvailableRange = { first: Date; last: Date };

export type TmdProblem =
	/** HTTP 401: the token is wrong or expired, so every other request would fail too. */
	| { kind: 'unauthorized'; message: string }
	/** HTTP 429. `retryAfterMs` is null when Retry-After is missing or is not whole seconds. */
	| { kind: 'rate-limited'; retryAfterMs: number | null; message: string }
	/** Not sent, because it could not start before the caller's deadline. */
	| { kind: 'not-sent'; message: string }
	| { kind: 'failed'; message: string };

export type RangeAnswer = { kind: 'range'; range: AvailableRange } | TmdProblem;

/** `hours` holds the requested hours TMD has, which may be none. */
export type HoursAnswer = { kind: 'hours'; hours: TmdHour[] } | TmdProblem;

/** One or two whole Asia/Bangkok days from 00:00 of `date` (YYYY-MM-DD): TMD allows 48 hours. */
export type HourlyRequest = { date: string; days: 1 | 2 };

/** A request that could not start before `deadline`, the rate limit's wait included, is not sent. */
export interface TmdApi {
	availableRange(deadline?: Date): Promise<RangeAnswer>;
	hourly(at: Coordinates, request: HourlyRequest, deadline?: Date): Promise<HoursAnswer>;
}

/**
 * The requests that cover today and the next two days for one Point. TMD answers 422 for a day
 * before the first or after the last day of its range, so those days are left out. Every request
 * here is therefore inside the range, and a 422 to one is a failure.
 */
export function planRequests(range: AvailableRange, now: Date): HourlyRequest[] {
	const today = dateBkk(now);
	const days = [0, 1, 2]
		.map((ahead) => addDays(today, ahead))
		.filter((day) => day >= dateBkk(range.first) && day <= dateBkk(range.last));
	const requests: HourlyRequest[] = [];
	for (let i = 0; i < days.length; i += 2) {
		requests.push({ date: days[i], days: i + 1 < days.length ? 2 : 1 });
	}
	return requests;
}

type BodyAnswer = { kind: 'body'; body: unknown } | TmdProblem;

/** TMD's own base URL. Only tmdApiFromEnv uses it, when TMD_BASE_URL is unset. */
const TMD_BASE_URL = 'https://data.tmd.go.th/nwpapi/v1';

/**
 * The client with the token from TMD_NWP_TOKEN, and the base URL from TMD_BASE_URL, which tests
 * point at the fake, or else the real API.
 */
export function tmdApiFromEnv(
	clock: Clock,
	env: Record<string, string | undefined> = process.env
): TmdApi {
	const token = env.TMD_NWP_TOKEN;
	if (!token) throw new Error('TMD_NWP_TOKEN is not set');
	return createTmdApi({ token, clock, baseUrl: env.TMD_BASE_URL || TMD_BASE_URL });
}

/**
 * Every request of one client, range checks included, shares one rate limiter on `clock`.
 * `baseUrl` has no default, so a test that forgets it cannot reach the real API: only tmdApiFromEnv
 * names the real host.
 */
export function createTmdApi(options: {
	token: string;
	baseUrl: string;
	clock: Clock;
	timeoutMs?: number;
}): TmdApi {
	const { token, baseUrl, clock, timeoutMs = REQUEST_TIMEOUT_MS } = options;
	const limited = createRateLimiter(clock);

	const get = async (
		path: string,
		params: Record<string, string>,
		deadline: Date | undefined
	): Promise<BodyAnswer> =>
		(await limited(() => send(path, params), deadline)) ?? {
			kind: 'not-sent',
			message: 'not sent, it could not start before the deadline'
		};

	const send = async (path: string, params: Record<string, string>): Promise<BodyAnswer> => {
		const url = new URL(`${baseUrl}${path}`);
		url.search = new URLSearchParams(params).toString();
		const signal = AbortSignal.timeout(timeoutMs);
		try {
			const response = await fetch(url, {
				headers: { accept: 'application/json', authorization: `Bearer ${token}` },
				// A followed redirect would be a request the rate limiter does not count.
				redirect: 'manual',
				signal
			});
			if (response.ok) return { kind: 'body', body: parseJson(await response.text()) };
			await response.body?.cancel();
			return problem(response);
		} catch (error) {
			const message = signal.aborted
				? `request timed out after ${timeoutMs} ms`
				: `request failed: ${networkReason(error)}`;
			return { kind: 'failed', message };
		}
	};

	return {
		async availableRange(deadline) {
			const answer = await get('/forecast/location/hourly', {}, deadline);
			if (answer.kind !== 'body') return answer;
			const range = parseRange(answer.body);
			return range ? { kind: 'range', range } : malformed('no available range');
		},
		async hourly(at, { date, days }, deadline) {
			const params = {
				lat: String(at.lat),
				lon: String(at.lon),
				fields: 'tc,rh',
				date,
				hour: '0',
				duration: String(24 * days)
			};
			const answer = await get('/forecast/location/hourly/at', params, deadline);
			if (answer.kind !== 'body') return answer;
			const hours = parseHours(answer.body);
			if (!hours) return malformed('no list of hours with valid times');
			const asked = [date, addDays(date, days - 1)];
			if (!hours.every((hour) => asked.includes(dateBkk(new Date(hour.timeEpoch * 1000))))) {
				return malformed('an hour outside the requested days');
			}
			return { kind: 'hours', hours };
		}
	};
}

function problem(response: Response): TmdProblem {
	const { status } = response;
	if (status === 401) {
		return { kind: 'unauthorized', message: 'HTTP 401: the token is wrong or expired' };
	}
	if (status === 429) {
		return {
			kind: 'rate-limited',
			retryAfterMs: retryAfterMs(response.headers.get('retry-after')),
			message: 'HTTP 429: over the rate limit'
		};
	}
	return { kind: 'failed', message: `HTTP ${status}` };
}

/** Why a request got no answer, without its URL or headers. */
function networkReason(error: unknown): string {
	const cause =
		error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
	if (typeof cause?.code === 'string') return cause.code;
	return error instanceof Error ? error.name : 'unknown error';
}

/**
 * Retry-After in milliseconds when it is whole seconds, else null. The header may also be an
 * HTTP-date. Which form TMD sends is not verified against the real API.
 */
function retryAfterMs(header: string | null): number | null {
	if (header === null || !/^\d+$/.test(header.trim())) return null;
	return Number(header.trim()) * 1000;
}

const malformed = (what: string): TmdProblem => ({
	kind: 'failed',
	message: `malformed response: ${what}`
});

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** `{"hourly_data":{"min":"2026-12-16T08:00:00+07:00","max":"2026-12-19T07:00:00+07:00"}}` */
function parseRange(body: unknown): AvailableRange | null {
	const data = field(body, 'hourly_data');
	const first = parseTime(field(data, 'min'));
	const last = parseTime(field(data, 'max'));
	if (first === null || last === null || first > last) return null;
	return { first: new Date(first), last: new Date(last) };
}

/**
 * `{"WeatherForecasts":[{"location":{…},"forecasts":[{"time":"…","data":{"tc":33.14,"rh":47.32}}]}]}`
 * An hour without a numeric tc and rh, such as the `"data":[]` TMD sends for the last hours of its
 * range, is left out as an hour TMD does not have.
 */
function parseHours(body: unknown): TmdHour[] | null {
	const places = field(body, 'WeatherForecasts');
	if (!Array.isArray(places) || places.length !== 1) return null;
	const forecasts = field(places[0], 'forecasts');
	if (!Array.isArray(forecasts)) return null;
	const hours: TmdHour[] = [];
	for (const forecast of forecasts) {
		const time = parseTime(field(forecast, 'time'));
		if (time === null) return null;
		const data = field(forecast, 'data');
		const tempC = field(data, 'tc');
		const humidity = field(data, 'rh');
		if (!isNumber(tempC) || !isNumber(humidity)) continue;
		hours.push({ timeEpoch: time / 1000, tempC, humidity });
	}
	return hours;
}

/** Epoch milliseconds of an ISO time that names its UTC offset, else null. */
function parseTime(value: unknown): number | null {
	if (typeof value !== 'string' || !/T.*(Z|[+-]\d\d:\d\d)$/.test(value)) return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : time;
}

const isNumber = (value: unknown): value is number => Number.isFinite(value);

function field(value: unknown, name: string): unknown {
	return typeof value === 'object' && value !== null
		? (value as Record<string, unknown>)[name]
		: undefined;
}
