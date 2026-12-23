import { afterEach, describe, expect, it, vi } from 'vitest';
import { steppedClock } from '../clock.ts';
import {
	FAKE_WEATHERAPI_KEY,
	startFakeWeatherApi,
	type FakeWeatherApi,
	type FakeWeatherApiAnswer
} from '../testing/fake-weatherapi.ts';
import { createRateLimiter } from './rate-limit.ts';
import { createWeatherApi, weatherApiFromEnv, WEATHERAPI_RATE_LIMIT } from './weatherapi.ts';

const at = { lat: 13.75542, lon: 100.4982 };
/** 12:00 on 2026-12-16 in Asia/Bangkok. */
const noon = new Date('2026-12-16T05:00:00Z');
const DATE = '2026-12-18';

let fake: FakeWeatherApi | undefined;
afterEach(async () => {
	vi.unstubAllGlobals();
	await fake?.close();
	fake = undefined;
});

async function weatherApi(
	options: { answer?: FakeWeatherApiAnswer; key?: string; timeoutMs?: number } = {}
) {
	const { answer, key = FAKE_WEATHERAPI_KEY, timeoutMs } = options;
	const clock = steppedClock(noon);
	fake = await startFakeWeatherApi({ now: clock.now, respond: answer && (() => answer) });
	const { baseUrl, requests } = fake;
	return { api: createWeatherApi({ key, baseUrl, clock, timeoutMs }), baseUrl, requests };
}

const epoch = (time: string) => Date.parse(`${time}+07:00`) / 1000;
const body = (hour: unknown) => ({ forecast: { forecastday: [{ hour }] } });

describe('day', () => {
	it('asks for three days of one place and gives the 24 hours of the requested one', async () => {
		const { api, requests } = await weatherApi();
		const answer = await api.day(at, DATE);
		expect(requests).toEqual([{ receivedAt: noon, keyAccepted: true, at, days: 3 }]);
		if (answer.kind !== 'day') throw new Error(answer.message);
		expect(answer.days).toBe(3);
		expect(answer.hours).toHaveLength(24);
		expect(answer.hours[0].timeEpoch).toBe(epoch('2026-12-18T00:00:00'));
		expect(answer.hours[15]).toEqual({
			timeEpoch: epoch('2026-12-18T15:00:00'),
			tempC: 32.5,
			humidity: 54
		});
	});

	it('takes the day from time_epoch in Asia/Bangkok, where it starts at 17:00 UTC', async () => {
		const hour = (time: string) => ({ time_epoch: epoch(time), temp_c: 30, humidity: 60 });
		const { api } = await weatherApi({
			answer: {
				kind: 'body',
				body: body([hour('2026-12-17T23:00:00'), hour('2026-12-18T00:00:00')])
			}
		});
		expect(await api.day(at, DATE)).toEqual({
			kind: 'day',
			days: 1,
			hours: [{ timeEpoch: epoch('2026-12-18T00:00:00'), tempC: 30, humidity: 60 }]
		});
	});

	it('leaves out an hour without a temperature or a humidity', async () => {
		const time_epoch = epoch('2026-12-18T13:00:00');
		const { api } = await weatherApi({
			answer: {
				kind: 'body',
				body: body([
					{ time_epoch, temp_c: null, humidity: 60 },
					{ time_epoch, temp_c: 30 }
				])
			}
		});
		expect(await api.day(at, DATE)).toEqual({ kind: 'day', days: 1, hours: [] });
	});

	it.each([
		['temp_c', '1e999'],
		['temp_c', '1e200'],
		['temp_c', '60.1'],
		['temp_c', '-50.1'],
		['humidity', '100.1'],
		['humidity', '-0.1']
	])('leaves out an hour whose %s is %s, which no weather has', async (name, value) => {
		const hour = { time_epoch: epoch('2026-12-18T13:00:00'), temp_c: 30, humidity: 60 };
		const text = JSON.stringify(body([{ ...hour, [name]: 'X' }])).replace('"X"', value);
		const { api } = await weatherApi({ answer: { kind: 'body', body: text } });
		expect(await api.day(at, DATE)).toEqual({ kind: 'day', days: 1, hours: [] });
	});

	it('does not follow a redirect, which would be a request it does not count', async () => {
		const redirects: (string | undefined)[] = [];
		vi.stubGlobal('fetch', async (_: URL, init: RequestInit) => {
			redirects.push(init.redirect);
			return new Response(null, { status: 302 });
		});
		const api = createWeatherApi({ key: 'x', baseUrl: 'http://fake', clock: steppedClock(noon) });
		expect(await api.day(at, DATE)).toEqual({ kind: 'failed', message: 'HTTP 302' });
		expect(redirects).toEqual(['manual']);
	});

	it.each<[string, unknown]>([
		['text that is not JSON', '<html>'],
		['no forecast', {}],
		['a day without hours', { forecast: { forecastday: [{}] } }],
		['an hour without a time', body([{ temp_c: 30, humidity: 60 }])],
		['a time no calendar has', body([{ time_epoch: 1e300, temp_c: 30, humidity: 60 }])]
	])('fails on %s', async (_, answered) => {
		const { api } = await weatherApi({ answer: { kind: 'body', body: answered } });
		expect(await api.day(at, DATE)).toEqual({
			kind: 'failed',
			message: 'malformed response: no days with lists of hours'
		});
	});

	it.each([
		['unauthorized', 401, 2006],
		['unauthorized', 403, 2007],
		['failed', 400, 1006],
		['failed', 302, 1]
	])(
		'is %s on HTTP %i, with the code and never the text or the key',
		async (kind, status, code) => {
			const { api } = await weatherApi({
				answer: { kind: 'error', status, code, message: `key ${FAKE_WEATHERAPI_KEY}` }
			});
			expect(await api.day(at, DATE)).toEqual({ kind, message: `HTTP ${status}, code ${code}` });
		}
	);

	it('is unauthorized though the body of the 403 never arrives', async () => {
		vi.stubGlobal('fetch', async () => {
			const broken = new ReadableStream({ start: (stream) => stream.error(new Error('cut')) });
			return new Response(broken, { status: 403 });
		});
		const { api } = await weatherApi();
		expect(await api.day(at, DATE)).toEqual({ kind: 'unauthorized', message: 'HTTP 403' });
	});

	it.each([
		['3', 3000],
		[undefined, 1000],
		['Wed, 16 Dec 2026 05:01:00 GMT', 1000]
	])('waits after HTTP 429 with Retry-After %s for %i ms', async (retryAfter, ms) => {
		const { api } = await weatherApi({ answer: { kind: 'rate-limited', retryAfter } });
		expect(await api.day(at, DATE)).toMatchObject({ kind: 'rate-limited', retryAfterMs: ms });
	});

	it('gives up on an answer that never comes', async () => {
		const { api } = await weatherApi({ answer: { kind: 'hang' }, timeoutMs: 50 });
		expect(await api.day(at, DATE)).toEqual({
			kind: 'failed',
			message: 'request timed out after 50 ms'
		});
	});

	it('names no URL when the connection is refused', async () => {
		const { api } = await weatherApi();
		await fake!.close();
		expect(await api.day(at, DATE)).toEqual({
			kind: 'failed',
			message: 'request failed: ECONNREFUSED'
		});
	});

	it('sends nothing at its deadline', async () => {
		const { api, requests } = await weatherApi();
		expect(await api.day(at, DATE, noon)).toMatchObject({ kind: 'not-sent' });
		expect(requests).toEqual([]);
	});
});

describe('the rate limit', () => {
	it('lets at most 10 requests arrive in any second', async () => {
		const clock = steppedClock(noon);
		const limited = createRateLimiter(clock, WEATHERAPI_RATE_LIMIT);
		const arrivals: number[] = [];
		for (let i = 0; i < 77; i++) {
			await limited(async () => {
				await clock.sleep((i * 37) % 90);
				arrivals.push(clock.now().getTime());
				await clock.sleep((i * 53) % 70);
			});
		}
		const busiest = Math.max(
			...arrivals.map((from) => arrivals.filter((t) => t >= from && t < from + 1000).length)
		);
		expect(busiest).toBeGreaterThan(5);
		expect(busiest).toBeLessThanOrEqual(10);
	});
});

describe('weatherApiFromEnv', () => {
	it.each([undefined, ''])('gives no client when WEATHERAPI_KEY is %j', (key) => {
		expect(weatherApiFromEnv(steppedClock(noon), { WEATHERAPI_KEY: key })).toBeNull();
	});

	it('uses the key and the base URL of the environment', async () => {
		const { baseUrl, requests } = await weatherApi();
		const env = { WEATHERAPI_KEY: FAKE_WEATHERAPI_KEY, WEATHERAPI_BASE_URL: baseUrl };
		const answer = await weatherApiFromEnv(steppedClock(noon), env)!.day(at, DATE);
		expect(answer.kind).toBe('day');
		expect(requests).toHaveLength(1);
	});

	it('names the real host only when no base URL is set', async () => {
		const asked: string[] = [];
		vi.stubGlobal('fetch', async (url: URL) => {
			asked.push(url.origin + url.pathname);
			return new Response('{}');
		});
		await weatherApiFromEnv(steppedClock(noon), { WEATHERAPI_KEY: 'x' })!.day(at, DATE);
		expect(asked).toEqual(['https://api.weatherapi.com/v1/forecast.json']);
	});
});
