import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { steppedClock } from '../clock.ts';
import {
	FAKE_TMD_TOKEN,
	startFakeTmd,
	type FakeTmd,
	type FakeTmdAnswer,
	type FakeTmdRange,
	type RespondTmd
} from '../testing/fake-tmd.ts';
import {
	createTmdApi,
	planRequests,
	tmdApiFromEnv,
	type AvailableRange,
	type TmdApi
} from './tmd.ts';

const at = { lat: 13.75542, lon: 100.4982 };
/** 12:00 on 2026-12-16 in Asia/Bangkok. */
const noon = new Date('2026-12-16T05:00:00Z');
const recordedRange = { min: '2026-12-16T08:00:00+07:00', max: '2026-12-19T07:00:00+07:00' };

let fake: FakeTmd | undefined;
afterEach(() => fake?.close());

async function tmd(
	options: {
		answer?: FakeTmdAnswer;
		respond?: RespondTmd;
		range?: FakeTmdRange;
		token?: string;
		timeoutMs?: number;
	} = {}
) {
	const { answer, range, token = FAKE_TMD_TOKEN, timeoutMs } = options;
	const respond = options.respond ?? (answer && (() => answer));
	const clock = steppedClock(noon);
	fake = await startFakeTmd({ now: clock.now, range, respond });
	const { baseUrl, requests } = fake;
	return { api: createTmdApi({ token, baseUrl, clock, timeoutMs }), baseUrl, requests };
}

const available = (min: string, max: string): AvailableRange => ({
	first: new Date(min),
	last: new Date(max)
});

describe('planRequests', () => {
	it('asks today and the next two days in requests of at most 48 hours', () => {
		expect(planRequests(available(recordedRange.min, recordedRange.max), noon)).toEqual([
			{ date: '2026-12-16', days: 2 },
			{ date: '2026-12-18', days: 1 }
		]);
	});

	it.each([
		['ends tomorrow', '2026-12-16T08:00:00+07:00', '2026-12-17T07:00:00+07:00', ['2026-12-16', 2]],
		['ends today', '2026-12-14T08:00:00+07:00', '2026-12-16T00:00:00+07:00', ['2026-12-16', 1]],
		[
			'starts tomorrow',
			'2026-12-17T08:00:00+07:00',
			'2026-12-20T07:00:00+07:00',
			['2026-12-17', 2]
		],
		[
			'starts in two days',
			'2026-12-18T23:00:00+07:00',
			'2026-12-20T07:00:00+07:00',
			['2026-12-18', 1]
		]
	])('leaves out the days outside a range that %s', (_, min, max, [date, days]) => {
		expect(planRequests(available(min, max), noon)).toEqual([{ date, days }]);
	});

	it.each([
		['ended yesterday', '2026-12-12T08:00:00+07:00', '2026-12-15T23:00:00+07:00'],
		['starts in three days', '2026-12-19T00:00:00+07:00', '2026-12-21T07:00:00+07:00']
	])('asks nothing when the range %s', (_, min, max) => {
		expect(planRequests(available(min, max), noon)).toEqual([]);
	});

	it('counts days in Asia/Bangkok, where a new day starts at 17:00 UTC', () => {
		const range = available(recordedRange.min, recordedRange.max);
		expect(planRequests(range, new Date('2026-12-16T16:59:59Z'))[0].date).toBe('2026-12-16');
		expect(planRequests(range, new Date('2026-12-16T17:00:00Z'))).toEqual([
			{ date: '2026-12-17', days: 2 },
			{ date: '2026-12-19', days: 1 }
		]);
	});
});

describe('availableRange', () => {
	it('gives the first and last hour TMD has', async () => {
		const { api } = await tmd();
		expect(await api.availableRange()).toEqual({
			kind: 'range',
			range: available(recordedRange.min, recordedRange.max)
		});
	});

	it.each([
		['no range', {}],
		[
			'a time without its offset',
			{ hourly_data: { ...recordedRange, min: '2026-12-16T08:00:00' } }
		],
		[
			'a time that is not one',
			{ hourly_data: { ...recordedRange, max: '2026-12-45T07:00:00+07:00' } }
		],
		['an end before its start', { hourly_data: { min: recordedRange.max, max: recordedRange.min } }]
	])('fails on a body with %s', async (_, body) => {
		const { api } = await tmd({ answer: { kind: 'body', body } });
		expect(await api.availableRange()).toMatchObject({ kind: 'failed' });
	});
});

describe('hourly', () => {
	it('asks only tc and rh of one place, for whole days from midnight', async () => {
		const { api, requests } = await tmd();
		await api.hourly(at, { date: '2026-12-16', days: 2 });
		expect(requests).toEqual([
			{
				receivedAt: noon,
				tokenAccepted: true,
				endpoint: 'hourly',
				at,
				fields: 'tc,rh',
				date: '2026-12-16',
				hour: 0,
				duration: 48
			}
		]);
	});

	it('gives the recorded hours, without those before the range starts', async () => {
		const { api } = await tmd();
		const answer = await api.hourly(at, { date: '2026-12-16', days: 2 });
		if (answer.kind !== 'hours') throw new Error(answer.message);
		expect(answer.hours).toHaveLength(40);
		expect(answer.hours[0]).toEqual({
			timeEpoch: Date.parse('2026-12-16T08:00:00+07:00') / 1000,
			tempC: 28.15,
			humidity: 76.6
		});
		expect(answer.hours.at(-1)?.timeEpoch).toBe(Date.parse('2026-12-17T23:00:00+07:00') / 1000);
	});

	it('succeeds with no hours on the last day, after the last hour', async () => {
		const body = readFileSync('docs/research/tmd-samples/hourly-2026-12-19-12h-empty.json', 'utf8');
		const { api } = await tmd({ answer: { kind: 'body', body } });
		expect(await api.hourly(at, { date: '2026-12-19', days: 1 })).toEqual({
			kind: 'hours',
			hours: []
		});
	});

	it('leaves out the hours TMD sends with "data":[], as at the end of its range on 2026-12-21', async () => {
		const range = { min: '2026-12-16T14:00:00+07:00', max: '2026-12-18T13:00:00+07:00' };
		const empty = (time: string) => time >= '2026-12-18T12';
		const { api } = await tmd({ range, answer: { kind: 'sample', empty } });
		const answer = await api.hourly(at, { date: '2026-12-18', days: 1 });
		expect(answer.kind === 'hours' && answer.hours.map((hour) => hour.timeEpoch)).toEqual(
			Array.from({ length: 12 }, (_, i) => Date.parse(`2026-12-17T17:00:00Z`) / 1000 + i * 3600)
		);
	});

	it('succeeds with no hours when every hour TMD sends is empty', async () => {
		const { api } = await tmd({ answer: { kind: 'sample', empty: () => true } });
		expect(await api.hourly(at, { date: '2026-12-17', days: 1 })).toEqual({
			kind: 'hours',
			hours: []
		});
	});

	it.each<[string, unknown]>([
		['an empty object', {}],
		['null', null],
		['a value that is not a number', { tc: '-', rh: 47 }],
		['a missing value', { tc: 33.1 }],
		['an infinite value', { tc: 'Infinity', rh: 47 }]
	])('leaves out an hour whose data is %s and keeps the others', async (_, data) => {
		const { api } = await tmd({
			answer: {
				kind: 'body',
				body: JSON.stringify(
					forecasts({ time: '2026-12-17T12:00:00+07:00', data }, hour13)
				).replace('"Infinity"', '1e999')
			}
		});
		expect(await api.hourly(at, { date: '2026-12-17', days: 1 })).toEqual({
			kind: 'hours',
			hours: [{ timeEpoch: Date.parse(hour13.time) / 1000, tempC: 33.1, humidity: 47 }]
		});
	});

	it.each([
		['tc', '60.1'],
		['tc', '-50.1'],
		['tc', '1e200'],
		['tc', '1e999'],
		['rh', '100.1'],
		['rh', '-0.1']
	])('leaves out an hour whose %s is %s, which no weather has', async (name, value) => {
		const hour12 = { time: '2026-12-17T12:00:00+07:00', data: { ...hour13.data, [name]: 'X' } };
		const body = JSON.stringify(forecasts(hour12, hour13)).replace('"X"', value);
		const { api } = await tmd({ answer: { kind: 'body', body } });
		expect(await api.hourly(at, { date: '2026-12-17', days: 1 })).toEqual({
			kind: 'hours',
			hours: [{ timeEpoch: Date.parse(hour13.time) / 1000, tempC: 33.1, humidity: 47 }]
		});
	});

	it.each([
		{ tc: -50, rh: 47 },
		{ tc: 60, rh: 47 },
		{ tc: 33.1, rh: 0 },
		{ tc: 33.1, rh: 100 }
	])('keeps an hour at the limit: %o', async (data) => {
		const { api } = await tmd({ answer: { kind: 'body', body: forecasts({ ...hour13, data }) } });
		expect(await api.hourly(at, { date: '2026-12-17', days: 1 })).toEqual({
			kind: 'hours',
			hours: [{ timeEpoch: Date.parse(hour13.time) / 1000, tempC: data.tc, humidity: data.rh }]
		});
	});

	it.each([
		['before the first day', { date: '2026-12-15', days: 1 }, at],
		['after the last day', { date: '2026-12-20', days: 1 }, at],
		['outside the area', { date: '2026-12-16', days: 1 }, { lat: 51.5, lon: -0.1 }]
	] as const)('fails on a request %s, HTTP 422', async (_, request, place) => {
		const { api } = await tmd();
		expect(await api.hourly(place, request)).toEqual({ kind: 'failed', message: 'HTTP 422' });
	});

	it.each<[string, FakeTmdAnswer]>([
		['cut-off JSON', { kind: 'body', body: '{"WeatherForecasts":' }],
		['an HTML page', { kind: 'body', body: '<html></html>' }],
		['null', { kind: 'body', body: null }],
		['no place', { kind: 'body', body: { WeatherForecasts: [] } }],
		['no list of hours', { kind: 'body', body: { WeatherForecasts: [{ location: at }] } }],
		[
			'hours that are not a list',
			{ kind: 'body', body: { WeatherForecasts: [{ forecasts: {} }] } }
		],
		['an hour without a time', { kind: 'body', body: forecasts({ data: hour13.data }) }],
		[
			'an empty hour without a time',
			{ kind: 'body', body: forecasts({ time: '', data: [] }, hour13) }
		],
		[
			'an absurd hour of a day after the requested one',
			{
				kind: 'body',
				body: forecasts({ time: '2026-12-18T00:00:00+07:00', data: { tc: 500, rh: 47 } }, hour13)
			}
		],
		[
			'an hour whose time does not name its offset',
			{ kind: 'body', body: forecasts({ ...hour13, time: '2026-12-17T13:00:00' }) }
		],
		[
			'an hour of a day before the requested one',
			{ kind: 'body', body: forecasts({ ...hour13, time: '2026-12-16T23:00:00+07:00' }) }
		],
		[
			'an hour of a day after the requested one',
			{ kind: 'body', body: forecasts({ ...hour13, time: '2026-12-18T00:00:00+07:00' }) }
		]
	])('fails on a 200 with %s', async (_, answer) => {
		const { api } = await tmd({ answer });
		const result = await api.hourly(at, { date: '2026-12-17', days: 1 });
		expect(result).toMatchObject({
			kind: 'failed',
			message: expect.stringContaining('malformed response')
		});
	});
});

const hour13 = { time: '2026-12-17T13:00:00+07:00', data: { tc: 33.1, rh: 47 } };

function forecasts(...hours: Record<string, unknown>[]) {
	return { WeatherForecasts: [{ location: at, forecasts: hours }] };
}

describe.each(['availableRange', 'hourly'] as const)('%s when TMD refuses or fails', (endpoint) => {
	const request = (api: TmdApi) =>
		endpoint === 'availableRange'
			? api.availableRange()
			: api.hourly(at, { date: '2026-12-16', days: 2 });
	const ask = async (options: Parameters<typeof tmd>[0]) => request((await tmd(options)).api);

	it('tells a refused token from other failures', async () => {
		expect(await ask({ token: 'wrong' })).toMatchObject({ kind: 'unauthorized' });
	});

	it.each([
		['2', 2000],
		[undefined, null],
		[' 10 ', 10_000],
		['soon', null],
		['Wed, 16 Dec 2026 05:01:00 GMT', null]
	])('reads a 429 with Retry-After %s as a wait of %s ms', async (retryAfter, retryAfterMs) => {
		const answer = { kind: 'rate-limited', retryAfter } as const;
		expect(await ask({ answer })).toMatchObject({ kind: 'rate-limited', retryAfterMs });
	});

	it.each([302, 403, 422, 500, 503])('fails on HTTP %i', async (status) => {
		const answer = { kind: 'error', status, message: 'no' } as const;
		expect(await ask({ answer })).toEqual({ kind: 'failed', message: `HTTP ${status}` });
	});

	it('fails on a request that hangs, after the timeout', async () => {
		expect(await ask({ answer: { kind: 'hang' }, timeoutMs: 50 })).toEqual({
			kind: 'failed',
			message: 'request timed out after 50 ms'
		});
	});

	it.each(['nothing', 'half the body'] as const)(
		'fails when the connection drops after %s, and the next request succeeds',
		async (after) => {
			const { api, requests } = await tmd({
				respond: (_, nth) => (nth === 1 ? { kind: 'drop', after } : { kind: 'sample' })
			});
			const dropped = await request(api);
			expect(dropped).toEqual({
				kind: 'failed',
				message: expect.stringMatching(/^request failed: /)
			});
			expect(JSON.stringify(dropped)).not.toContain(FAKE_TMD_TOKEN);
			expect(await request(api)).toMatchObject({
				kind: endpoint === 'availableRange' ? 'range' : 'hours'
			});
			expect(requests).toHaveLength(2);
		}
	);

	it('is not sent from the deadline on', async () => {
		const { api, requests } = await tmd();
		const answer =
			endpoint === 'availableRange'
				? await api.availableRange(noon)
				: await api.hourly(at, { date: '2026-12-16', days: 2 }, noon);
		expect(answer).toMatchObject({ kind: 'not-sent' });
		expect(requests).toEqual([]);
	});

	it('decides by the status alone, whatever TMD writes', async () => {
		const message =
			'Unauthenticated. Too Many Attempts. The date must be a date before 2026-12-19.';
		expect(await ask({ answer: { kind: 'error', status: 500, message } })).toEqual({
			kind: 'failed',
			message: 'HTTP 500'
		});
	});

	it.each<FakeTmdAnswer>([
		{ kind: 'error', status: 401, message: `token ${FAKE_TMD_TOKEN}` },
		{ kind: 'error', status: 429, message: `token ${FAKE_TMD_TOKEN}` },
		{ kind: 'error', status: 422, message: `token ${FAKE_TMD_TOKEN}` },
		{ kind: 'body', body: `token ${FAKE_TMD_TOKEN}` }
	])('never repeats a token TMD echoes: %o', async (answer) => {
		const result = await ask({ answer });
		expect(result).toHaveProperty('message');
		expect(JSON.stringify(result)).not.toContain(FAKE_TMD_TOKEN);
	});
});

describe('the client', () => {
	it('fails without naming the token when nothing answers or the token cannot be sent', async () => {
		const { api, baseUrl } = await tmd();
		await fake?.close();
		expect(await api.availableRange()).toEqual({
			kind: 'failed',
			message: 'request failed: ECONNREFUSED'
		});
		const unsendable = createTmdApi({ token: 'sec\nret', baseUrl, clock: steppedClock(noon) });
		expect(await unsendable.availableRange()).toEqual({
			kind: 'failed',
			message: 'request failed: TypeError'
		});
	});

	it('does not follow a redirect, which would be a request it does not count', async () => {
		const location = '/forecast/location/hourly';
		const { api, requests } = await tmd({
			answer: { kind: 'error', status: 302, message: 'moved', location }
		});
		expect(await api.availableRange()).toEqual({ kind: 'failed', message: 'HTTP 302' });
		expect(requests).toHaveLength(1);
	});

	it('needs TMD_NWP_TOKEN', () => {
		expect(() => tmdApiFromEnv(steppedClock(noon), {})).toThrow('TMD_NWP_TOKEN is not set');
	});

	it('counts range checks and forecasts together toward 60 requests in any minute', async () => {
		const { api, requests } = await tmd();
		for (let i = 0; i < 40; i++) {
			await api.availableRange();
			await api.hourly(at, { date: '2026-12-16', days: 2 });
		}
		const times = requests.map((request) => request.receivedAt.getTime());
		expect(times).toHaveLength(80);
		expect(times[59]).toBe(noon.getTime());
		expect(times[60] - times[59]).toBeGreaterThanOrEqual(60_000);
	});
});
