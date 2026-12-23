/**
 * The WeatherAPI.com boundary, for the day after tomorrow only (ADR 0008). Answers are parsed here,
 * so no caller sees WeatherAPI's JSON or HTTP. The key travels in the URL, the only place WeatherAPI
 * takes it from, so no message built here quotes a URL or WeatherAPI's error text.
 */

import { dateBkk } from '../bangkok-time.ts';
import type { Clock } from '../clock.ts';
import { createRateLimiter, type RateLimit } from './rate-limit.ts';
import {
	field,
	getJson,
	isNumber,
	malformed,
	NOT_SENT,
	parseJson,
	retryAfterMs,
	type RequestProblem
} from './request.ts';
import type { Coordinates } from './tmd.ts';

export type WeatherApiHour = { timeEpoch: number; tempC: number; humidity: number };

/** `days` counts the days of the answer, `hours` holds what it has of the requested one. */
export type DayAnswer = { kind: 'day'; days: number; hours: WeatherApiHour[] } | RequestProblem;

/** A request that could not start before `deadline`, the rate limit's wait included, is not sent. */
export interface WeatherApi {
	/** One Asia/Bangkok day (YYYY-MM-DD) of the three the free plan gives, today the first. */
	day(at: Coordinates, date: string, deadline?: Date): Promise<DayAnswer>;
}

/** The free plan's 10 requests a second, with 0.1 s to spare. */
export const WEATHERAPI_RATE_LIMIT: RateLimit = { requests: 10, windowMs: 1100 };
/** The wait after a 429 without Retry-After in whole seconds: the limit counts a second. */
const DEFAULT_RETRY_AFTER_MS = 1000;
const REQUEST_TIMEOUT_MS = 10 * 1000;

/** WeatherAPI's own base URL. Only weatherApiFromEnv uses it, when WEATHERAPI_BASE_URL is unset. */
const WEATHERAPI_BASE_URL = 'https://api.weatherapi.com/v1';

/**
 * The client with the key from WEATHERAPI_KEY, or null when it is not set, and the base URL from
 * WEATHERAPI_BASE_URL, which tests point at the fake, or else the real API.
 */
export function weatherApiFromEnv(
	clock: Clock,
	env: Record<string, string | undefined> = process.env
): WeatherApi | null {
	const key = env.WEATHERAPI_KEY;
	if (!key) return null;
	return createWeatherApi({ key, clock, baseUrl: env.WEATHERAPI_BASE_URL || WEATHERAPI_BASE_URL });
}

/** `baseUrl` has no default, so a test that forgets it cannot reach the real API. */
export function createWeatherApi(options: {
	key: string;
	baseUrl: string;
	clock: Clock;
	timeoutMs?: number;
}): WeatherApi {
	const { key, baseUrl, clock, timeoutMs = REQUEST_TIMEOUT_MS } = options;
	const limited = createRateLimiter(clock, WEATHERAPI_RATE_LIMIT);
	return {
		async day(at, date, deadline) {
			const url = new URL(`${baseUrl}/forecast.json`);
			url.search = new URLSearchParams({
				key,
				q: `${at.lat},${at.lon}`,
				days: '3',
				aqi: 'no',
				alerts: 'no'
			}).toString();
			const send = () => getJson(url, { timeoutMs, problemOf: problem });
			const answer = (await limited(send, deadline)) ?? NOT_SENT;
			if (answer.kind !== 'body') return answer;
			return parseDay(answer.body, date) ?? malformed('no days with lists of hours');
		}
	};
}

/**
 * 401 is a wrong key, and 403 a disabled one or a used-up monthly quota, so either way every other
 * request would fail too.
 */
async function problem(response: Response): Promise<RequestProblem> {
	const { status } = response;
	if (status === 429) {
		return {
			kind: 'rate-limited',
			retryAfterMs: retryAfterMs(response) ?? DEFAULT_RETRY_AFTER_MS,
			message: 'HTTP 429: over the rate limit'
		};
	}
	const code = field(field(parseJson(await response.text().catch(() => '')), 'error'), 'code');
	return {
		kind: status === 401 || status === 403 ? 'unauthorized' : 'failed',
		message: Number.isInteger(code) ? `HTTP ${status}, code ${code}` : `HTTP ${status}`
	};
}

/**
 * `{"forecast":{"forecastday":[{"hour":[{"time_epoch":1797267600,"temp_c":24.5,"humidity":84}]}]}}`
 * An hour whose temp_c or humidity is missing or is none that weather has is left out, as an hour
 * WeatherAPI does not have. One such number would otherwise set the day's highest value.
 */
function parseDay(body: unknown, date: string): DayAnswer | null {
	const days = field(field(body, 'forecast'), 'forecastday');
	if (!Array.isArray(days)) return null;
	const hours: WeatherApiHour[] = [];
	for (const day of days) {
		const list = field(day, 'hour');
		if (!Array.isArray(list)) return null;
		for (const hour of list) {
			const timeEpoch = field(hour, 'time_epoch');
			const tempC = field(hour, 'temp_c');
			const humidity = field(hour, 'humidity');
			// An instant past the last one Date can hold would make the day below throw.
			if (!isNumber(timeEpoch) || Number.isNaN(new Date(timeEpoch * 1000).getTime())) return null;
			if (!isWithin(tempC, -50, 60) || !isWithin(humidity, 0, 100)) continue;
			if (dateBkk(new Date(timeEpoch * 1000)) === date) hours.push({ timeEpoch, tempC, humidity });
		}
	}
	return { kind: 'day', days: days.length, hours };
}

const isWithin = (value: unknown, min: number, max: number): value is number =>
	isNumber(value) && value >= min && value <= max;
