import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { points } from '../../reference/index.ts';
import { hourlySlotAt } from '../bangkok-time.ts';
import { steppedClock, type Clock } from '../clock.ts';
import { openDb, type Db } from '../db/client.ts';
import { weatherapiFetchRun, weatherapiPointDay } from '../db/schema.ts';
import {
	FAKE_WEATHERAPI_KEY,
	startFakeWeatherApi,
	type FakeWeatherApi,
	type FakeWeatherApiAnswer,
	type FakeWeatherApiRequest,
	type RespondWeatherApi
} from '../testing/fake-weatherapi.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { inAttemptOrder } from './hourly-policy.ts';
import { MAX_SLOT_REQUESTS, runWeatherApiJob } from './weatherapi-fetch.ts';
import { createWeatherApi } from './weatherapi.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** An instant of 2026-12-16 in Asia/Bangkok. */
const bkk = (time: string) => new Date(`2026-12-16T${time}+07:00`);
const slot = bkk('10:00:00');
const after = (instant: Date, ms: number) => new Date(instant.getTime() + ms);

/** The Points that the first attempt of the 10:00 slot asks for first. */
const [first, second] = inAttemptOrder(points, slot, 1);
const isFor = ({ at }: FakeWeatherApiRequest, point: (typeof points)[number]) =>
	at.lat === point.lat && at.lon === point.lon;
const error = (status: number, code = 9999): FakeWeatherApiAnswer => ({
	kind: 'error',
	status,
	code,
	message: 'boom'
});
const sample: FakeWeatherApiAnswer = { kind: 'sample' };

const fakes: FakeWeatherApi[] = [];
let db: Db;
let logs: string[];

beforeEach(() => {
	db = openDb(tempDbPath());
	logs = [];
	vi.spyOn(console, 'log').mockImplementation((line) => logs.push(line));
});
afterEach(async () => {
	vi.restoreAllMocks();
	db.$client.close();
	await Promise.all(fakes.splice(0).map((fake) => fake.close()));
});

/** Runs one job that starts at `at`, on a clock that moves only when the job waits. */
async function fetchAt(
	at: Date,
	options: { respond?: RespondWeatherApi; clock?: Clock; timeoutMs?: number } = {}
) {
	const { respond, clock = steppedClock(at), timeoutMs } = options;
	const fake = await startFakeWeatherApi({ now: clock.now, respond });
	fakes.push(fake);
	const { baseUrl, requests } = fake;
	const api = createWeatherApi({ key: FAKE_WEATHERAPI_KEY, baseUrl, clock, timeoutMs });
	const job = await runWeatherApiJob({ db, api, clock, slot: hourlySlotAt(clock.now()) });
	return { ...job!, requests };
}

const runs = () => db.select().from(weatherapiFetchRun).orderBy(asc(weatherapiFetchRun.id)).all();
const days = () =>
	new Map(
		db
			.select()
			.from(weatherapiPointDay)
			.all()
			.map((row) => [row.pointId, row])
	);

describe('one fetch', () => {
	it('stores the day after tomorrow for all 77 Points, one row each, and records the run', async () => {
		const { requests } = await fetchAt(bkk('10:07:30'));
		expect(requests).toHaveLength(77);
		expect(runs()).toEqual([
			expect.objectContaining({
				scheduledSlot: slot,
				attempt: 1,
				startedAt: bkk('10:07:30'),
				status: 'ok',
				slotPoints: 77,
				fetchedPoints: 77,
				requests: 77,
				error: null
			})
		]);
		expect(days().size).toBe(77);
		// 32.5 °C at 54 %, by docs/research/heat_index_compare.py; the answer's own heatindex_c is 70.
		expect(days().get(first.dist_code)).toEqual({
			pointId: first.dist_code,
			dateBkk: '2026-12-18',
			dailyMaxHeatIndex: expect.closeTo(36.409, 3),
			maxTempC: 32.5,
			scheduledSlot: slot,
			fetchedAt: bkk('10:07:30')
		});
		expect(logs).toEqual(['fetch: weatherapi run 1 attempt 1 ok, 77 of 77 points, 77 fetched']);
	});

	it('takes the highest values over every hour, those outside 10:00 to 18:00 included', async () => {
		const hour = (h: number, temp_c: number) => ({
			time_epoch: bkk('00:00:00').getTime() / 1000 + (48 + h) * 3600,
			temp_c,
			humidity: 70
		});
		const hours = Array.from({ length: 24 }, (_, h) => hour(h, h === 20 ? 34 : 28));
		await fetchAt(slot, {
			respond: () => ({ kind: 'body', body: { forecast: { forecastday: [{ hour: hours }] } } })
		});
		expect(days().get(first.dist_code)).toMatchObject({
			dailyMaxHeatIndex: expect.closeTo(46.78, 2),
			maxTempC: 34
		});
	});

	it('leaves out only the Point whose answer has an absurd number at midday', async () => {
		const { attempts } = await fetchAt(slot, {
			respond: (request) => {
				if (!isFor(request, first)) return sample;
				const hour = Array.from({ length: 24 }, (_, h) => ({
					time_epoch: bkk('00:00:00').getTime() / 1000 + (48 + h) * 3600,
					temp_c: h === 13 ? 1e200 : 30,
					humidity: 60
				}));
				return { kind: 'body', body: { forecast: { forecastday: [{ hour }] } } };
			}
		});
		expect(attempts[0]).toMatchObject({ status: 'partial', fetchedPoints: 76 });
		expect(days().has(first.dist_code)).toBe(false);
	});

	it('dates each value from its own answer, not from the start of the attempt', async () => {
		await fetchAt(slot);
		const fetchedAt = inAttemptOrder(points, slot, 1).map((point) =>
			days().get(point.dist_code)!.fetchedAt.getTime()
		);
		expect(fetchedAt[0]).toBe(slot.getTime());
		// 77 requests at 10 per 1.1 s: the last one waits for seven windows.
		expect(fetchedAt[76]).toBe(slot.getTime() + 7 * 1100);
	});

	it('replaces the row of the hour before', async () => {
		await fetchAt(slot);
		await fetchAt(bkk('11:00:00'), { respond: () => ({ kind: 'sample', tempOffsetC: 2 }) });
		expect(days().size).toBe(77);
		expect(days().get(first.dist_code)).toMatchObject({
			maxTempC: 34.5,
			scheduledSlot: bkk('11:00:00')
		});
	});
});

describe('a Point that fails', () => {
	it.each([10, 13, 18])('stores nothing when its answer lacks %i:00', async (lacking) => {
		await fetchAt(slot);
		const before = days().get(first.dist_code);
		await fetchAt(bkk('11:00:00'), {
			respond: (request) =>
				isFor(request, first)
					? { kind: 'sample', tempOffsetC: 3, hours: (time) => !time.endsWith(`${lacking}:00`) }
					: { kind: 'sample', tempOffsetC: 3 }
		});
		expect(days().get(first.dist_code)).toEqual(before);
		expect(days().get(second.dist_code)?.maxTempC).toBe(35.5);
		expect(runs().at(-1)).toMatchObject({
			attempt: 3,
			status: 'partial',
			slotPoints: 76,
			error: `1 failed; first: point ${first.dist_code}: WeatherAPI lacks ${lacking}:00`
		});
	});

	it('is stored though its answer lacks an hour outside 10:00 to 18:00', async () => {
		await fetchAt(slot, {
			respond: () => ({
				kind: 'sample',
				hours: (time) => !/(09|19):00$/.test(time)
			})
		});
		expect(days().size).toBe(77);
	});

	it('is asked for again alone, five minutes after the attempt before ended', async () => {
		const failing = [first, second];
		const { requests } = await fetchAt(slot, {
			respond: (request, nth) =>
				nth === 1 && failing.some((point) => isFor(request, point)) ? error(500) : sample
		});
		const [one, two] = runs();
		expect(runs()).toHaveLength(2);
		expect([one.status, one.slotPoints, one.requests]).toEqual(['partial', 75, 77]);
		expect([two.status, two.slotPoints, two.requests]).toEqual(['ok', 77, 2]);
		expect(two.startedAt).toEqual(after(one.finishedAt!, 5 * MINUTE));
		const retry = requests.slice(77);
		expect(retry).toHaveLength(2);
		for (const request of retry) {
			expect(failing.some((point) => isFor(request, point))).toBe(true);
		}
	});
});

describe('what ends an attempt', () => {
	it.each([
		[401, 2006],
		[403, 2007]
	])('HTTP %i: it asks nothing more in the slot', async (status, code) => {
		const { requests } = await fetchAt(slot, { respond: () => error(status, code) });
		expect(requests).toHaveLength(1);
		expect(runs()).toEqual([
			expect.objectContaining({
				status: 'failed',
				requests: 1,
				error: `stopped by unauthorized; point ${first.dist_code}: HTTP ${status}, code ${code}`
			})
		]);
	});

	it('its deadline, 2 minutes after its start', async () => {
		const clock = steppedClock(slot);
		const { requests } = await fetchAt(slot, {
			clock,
			respond: () => {
				void clock.sleep(10_000);
				return error(500);
			}
		});
		expect(requests.filter(({ receivedAt }) => receivedAt < bkk('10:05:00'))).toHaveLength(12);
		expect(runs()[0]).toMatchObject({ requests: 12, finishedAt: bkk('10:02:00') });
		expect(runs()[0].error).toMatch(/^stopped by deadline; /);
	});

	it('its five waits on HTTP 429, a second each', async () => {
		const { requests } = await fetchAt(slot, { respond: () => ({ kind: 'rate-limited' }) });
		expect(requests.map(({ receivedAt }) => receivedAt).slice(0, 7)).toEqual([
			...[0, 1, 2, 3, 4, 5].map((s) => after(slot, s * 1000)),
			after(slot, 5000 + 5 * MINUTE)
		]);
		expect(runs()[0]).toMatchObject({ status: 'failed', requests: 1 });
	});

	it('goes on after a 429 it waited out', async () => {
		const { requests } = await fetchAt(slot, {
			respond: (request, nth) =>
				isFor(request, first) && nth === 1 ? { kind: 'rate-limited', retryAfter: '2' } : sample
		});
		expect(requests).toHaveLength(78);
		expect(runs()).toEqual([expect.objectContaining({ status: 'ok', requests: 77 })]);
	});
});

describe('the monthly quota', () => {
	it('fits the slots of the longest month', () => {
		expect(MAX_SLOT_REQUESTS).toBe(134);
		expect(MAX_SLOT_REQUESTS * 24 * 31).toBeLessThanOrEqual(100_000);
	});

	it('leaves a slot 134 requests, whatever fails', async () => {
		const { requests, refused } = await fetchAt(slot, { respond: () => error(500) });
		expect(requests).toHaveLength(134);
		expect(runs().map((run) => run.requests)).toEqual([77, 57]);
		expect(refused).toMatchObject({ refused: 'no-request-left' });
		expect(logs.at(-1)).toBe(
			'fetch: weatherapi no attempt for the slot 2026-12-16T03:00:00.000Z at 2026-12-16T03:10:13.200Z: it used its share of the monthly quota'
		);
	});

	it('counts the whole share of a killed attempt', async () => {
		db.insert(weatherapiFetchRun)
			.values({ scheduledSlot: slot, attempt: 1, startedAt: slot, requests: 77 })
			.run();
		const { requests } = await fetchAt(bkk('10:12:00'), { respond: () => error(500) });
		expect(requests).toHaveLength(134 - 77);
	});
});

describe('two jobs on one slot', () => {
	it('never run an attempt at once', async () => {
		db.insert(weatherapiFetchRun)
			.values({ scheduledSlot: slot, attempt: 1, startedAt: slot, requests: 77 })
			.run();
		const { requests, refused } = await fetchAt(bkk('10:11:59.999'));
		expect(requests).toEqual([]);
		expect(refused).toMatchObject({ refused: 'busy', attempt: 1 });
	});

	it('stores nothing in an attempt that outlived its lease', async () => {
		const clock = steppedClock(slot);
		const asleep = fetchAt(slot, {
			clock,
			respond: (request) => {
				if (isFor(request, second)) void clock.sleep(12 * MINUTE);
				return sample;
			}
		});
		await expect(asleep).rejects.toThrow('run 1 outlived its lease and stored nothing');
		expect(days().size).toBe(0);
		expect(runs()).toEqual([expect.objectContaining({ status: null, requests: 77 })]);
	});

	it('leaves neither values nor a result when the write of the run fails', async () => {
		db.$client.exec(
			"CREATE TRIGGER broken BEFORE UPDATE ON weatherapi_fetch_run BEGIN SELECT raise(ABORT, 'disk'); END"
		);
		await expect(fetchAt(slot)).rejects.toThrow();
		expect(days().size).toBe(0);
	});
});

describe('values over 24 hours old', () => {
	const seed = (fetchedAt: Date) =>
		db
			.insert(weatherapiPointDay)
			.values({
				pointId: first.dist_code,
				dateBkk: '2026-12-17',
				dailyMaxHeatIndex: 40,
				maxTempC: 34,
				scheduledSlot: hourlySlotAt(fetchedAt),
				fetchedAt
			})
			.run();
	const now = bkk('10:55:00');
	const noFetch = {
		'no key is set': () => runWeatherApiJob({ db, api: null, clock: steppedClock(now), slot }),
		'the slot allows no attempt': () => fetchAt(now)
	};

	it.each(Object.entries(noFetch))('are deleted when %s', async (_, run) => {
		seed(after(now, -24 * HOUR - 1));
		await run();
		expect(runs()).toEqual([]);
		expect(days().size).toBe(0);
	});

	it.each(Object.entries(noFetch))('stay at exactly 24 hours when %s', async (_, run) => {
		seed(after(now, -24 * HOUR));
		await run();
		expect(days().size).toBe(1);
	});
});
