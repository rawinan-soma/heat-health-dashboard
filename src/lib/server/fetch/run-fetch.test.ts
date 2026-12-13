import { asc, count, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { points, type Point } from '../../reference/index.ts';
import { steppedClock } from '../clock.ts';
import { openDb, type Db } from '../db/client.ts';
import { fetchRun, forecastHour } from '../db/schema.ts';
import {
	FAKE_WEATHERAPI_KEY,
	QUOTA_EXCEEDED,
	startFakeWeatherApi,
	type FakeForecast,
	type Respond
} from '../testing/fake-weatherapi.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { runFetch, runFetchJob } from './run-fetch.ts';
import { createWeatherApi, type Coordinates, type WeatherApi } from './weatherapi.ts';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
// 18:00 Asia/Bangkok on 2026-12-13, which is 11:00 UTC.
const slot = new Date('2026-12-13T11:00:00Z');
const start = new Date('2026-12-13T11:02:00Z');
const PHITSANULOK = points.find((p) => p.dist_code === '6501')!;
const SAMPLE_HOURS_PER_DAY = 13;

let closeFake: (() => Promise<void>) | undefined;
afterEach(async () => {
	await closeFake?.();
	closeFake = undefined;
	vi.restoreAllMocks();
});

type Asked = { pointId: string; at: number };

/** Runs the fetch against a fake WeatherAPI on a stepped clock, recording each request's time. */
async function setUp(db: Db, respond?: Respond) {
	const clock = steppedClock(start);
	const fake = await startFakeWeatherApi({ now: clock.now, respond });
	closeFake = fake.close;
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const real = createWeatherApi({ key: FAKE_WEATHERAPI_KEY, baseUrl: fake.baseUrl });
	const asked: Asked[] = [];
	const weatherApi: WeatherApi = {
		forecast(at, days) {
			asked.push({ pointId: pointAt(at).dist_code, at: clock.now().getTime() });
			return real.forecast(at, days);
		}
	};
	const deps = { db, weatherApi, clock, slot, forecastDays: 2 };
	const logs = () => log.mock.calls.map((args) => args.join(' '));
	return { deps, clock, fake, asked, logs };
}

const pointAt = (at: Coordinates) => points.find((p) => p.lat === at.lat && p.lon === at.lon)!;

/** Answers `answer` for the listed Points and the recorded sample for every other Point. */
const failing =
	(answer: (nth: number) => FakeForecast | null, ...failingPoints: Point[]): Respond =>
	(at, nth) =>
		(failingPoints.includes(pointAt(at)) && answer(nth)) || { kind: 'sample' };

const SERVER_ERROR: FakeForecast = { kind: 'error', status: 500, code: 0, message: 'boom' };

const runs = (db: Db) =>
	db
		.select({
			attempt: fetchRun.attempt,
			status: fetchRun.status,
			forecastPoints: fetchRun.forecastPoints,
			startedAt: fetchRun.startedAt
		})
		.from(fetchRun)
		.orderBy(asc(fetchRun.id))
		.all();

const storedPoints = (db: Db) =>
	new Set(
		db
			.selectDistinct({ pointId: forecastHour.pointId })
			.from(forecastHour)
			.all()
			.map((r) => r.pointId)
	);

describe('runFetch', () => {
	it('stores today and two forecast days for all 126 Points and records an ok Fetch Run', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db);
		const result = await runFetch(deps);

		expect(fake.requests).toHaveLength(126);
		expect(fake.requests.every((r) => r.days === 3 && r.keyAccepted)).toBe(true);
		expect(result).toMatchObject({ id: 1, attempt: 1, status: 'ok', forecastPoints: 126 });
		expect(db.select().from(fetchRun).all()).toEqual([
			{
				id: 1,
				scheduledSlot: slot,
				attempt: 1,
				startedAt: start,
				finishedAt: expect.any(Date),
				status: 'ok',
				forecastPoints: 126,
				fetchedPoints: 126,
				historyPoints: 0,
				error: null
			}
		]);
		const [{ rows }] = db.select({ rows: count() }).from(forecastHour).all();
		expect(rows).toBe(126 * 3 * SAMPLE_HOURS_PER_DAY);
	});

	it('stores each hour with its Asia/Bangkok date, the attempt start as fetchedAt and the raw provider values', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(db);
		await runFetch(deps);
		const [first] = db
			.select()
			.from(forecastHour)
			.orderBy(asc(forecastHour.pointId), asc(forecastHour.timeEpoch))
			.limit(1)
			.all();
		// The sample's first hour is 06:00 Asia/Bangkok on 2026-12-13, which is 23:00 UTC the day before.
		expect(first).toEqual({
			pointId: points.map((p) => p.dist_code).sort()[0],
			timeEpoch: Date.parse('2026-12-12T23:00:00Z') / 1000,
			dateBkk: '2026-12-13',
			fetchedAt: start,
			scheduledSlot: slot,
			tempC: 24.5,
			humidity: 89,
			heatindexC: 26.9
		});
	});

	it('starts requests at most 10 a second', async () => {
		const db = openDb(tempDbPath());
		const { deps, asked } = await setUp(db);
		await runFetch(deps);
		const gaps = asked.slice(1).map((request, i) => request.at - asked[i].at);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(100);
	});

	it('stores the Points that answer when others fail or answer malformed, and logs each failure without the key', async () => {
		const db = openDb(tempDbPath());
		const [first, second, third] = points;
		const { deps, logs } = await setUp(db, (at) => {
			if (pointAt(at) === first) return SERVER_ERROR;
			if (pointAt(at) === second) return { kind: 'malformed' };
			if (pointAt(at) === third)
				return {
					kind: 'error',
					status: 400,
					code: 1006,
					message: 'No location found matching parameter q'
				};
			return { kind: 'sample' };
		});
		const result = await runFetch(deps);

		expect(result).toMatchObject({ status: 'partial', forecastPoints: 123 });
		const stored = storedPoints(db);
		expect(stored.size).toBe(123);
		for (const point of [first, second, third]) expect(stored.has(point.dist_code)).toBe(false);
		expect(logs()).toEqual([
			`fetch: point ${first.dist_code}: HTTP 500 code 0: boom`,
			`fetch: point ${second.dist_code}: malformed response: no forecast days`,
			`fetch: point ${third.dist_code}: HTTP 400 code 1006: No location found matching parameter q`
		]);
		expect(logs().join('\n')).not.toContain(FAKE_WEATHERAPI_KEY);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(
			`3 points failed; first: point ${first.dist_code}: HTTP 500 code 0: boom`
		);
	});

	it('records a failed Fetch Run when no Point answers', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(db, () => SERVER_ERROR);
		const result = await runFetch(deps);
		expect(result).toMatchObject({
			status: 'failed',
			forecastPoints: 0,
			fetchedPoints: 0,
			stoppedBy: null
		});
		expect(db.select({ rows: count() }).from(forecastHour).all()).toEqual([{ rows: 0 }]);
	});

	it('waits as long as Retry-After says on HTTP 429, then asks the same Point again', async () => {
		const db = openDb(tempDbPath());
		const { deps, asked, logs } = await setUp(
			db,
			failing((nth) => (nth === 1 ? { kind: 'rate-limited', retryAfterS: 2 } : null), PHITSANULOK)
		);
		const result = await runFetch(deps);

		expect(result).toMatchObject({ status: 'ok', forecastPoints: 126 });
		const phitsanulok = asked.filter((r) => r.pointId === PHITSANULOK.dist_code);
		expect(phitsanulok).toHaveLength(2);
		expect(phitsanulok[1].at - phitsanulok[0].at).toBeGreaterThanOrEqual(2000);
		expect(logs()).toEqual([]);
	});

	it('stops the attempt after five waits on 429 in all, and leaves the rest to the retry', async () => {
		const db = openDb(tempDbPath());
		const before = points.indexOf(PHITSANULOK);
		const { deps, asked, logs } = await setUp(
			db,
			failing(() => ({ kind: 'rate-limited', retryAfterS: 1 }), PHITSANULOK)
		);
		const result = await runFetch(deps);

		expect(result).toMatchObject({
			status: 'partial',
			forecastPoints: before,
			fetchedPoints: before,
			stoppedBy: 'rate-limit'
		});
		expect(asked).toHaveLength(before + 6);
		expect(logs()).toEqual([
			`fetch: point 6501: HTTP 429 code 2012: API calls per second exceeded.`
		]);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(
			'rate limited, attempt stopped; point 6501: HTTP 429 code 2012: API calls per second exceeded.'
		);
	});

	it('stops the attempt at once when Retry-After is over a minute', async () => {
		const db = openDb(tempDbPath());
		const { deps, asked, clock } = await setUp(db, () => ({
			kind: 'rate-limited',
			retryAfterS: 120
		}));
		const results = await runFetchJob(deps);

		expect(results.map((r) => [r.attempt, r.status, r.stoppedBy])).toEqual([
			[1, 'failed', 'rate-limit'],
			[2, 'failed', 'rate-limit'],
			[3, 'failed', 'rate-limit'],
			[4, 'failed', 'rate-limit']
		]);
		expect(asked).toHaveLength(4);
		expect(clock.now().getTime()).toBeLessThan(slot.getTime() + HOUR);
	});

	it('stops the attempt on HTTP 403 code 2007, keeps what it got and records it failed', async () => {
		const db = openDb(tempDbPath());
		const sixth = points[5];
		const { deps, fake } = await setUp(
			db,
			failing(() => QUOTA_EXCEEDED, sixth)
		);
		const results = await runFetchJob(deps);

		expect(fake.requests).toHaveLength(6);
		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({
			status: 'failed',
			forecastPoints: 5,
			fetchedPoints: 5,
			stoppedBy: 'quota'
		});
		expect(storedPoints(db).size).toBe(5);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(
			`quota exceeded, attempt stopped; point ${sixth.dist_code}: HTTP 403 code 2007: API key has exceeded calls per month quota.`
		);
	});

	it('deletes every Forecast Set whose oldest fetch is over 24 hours old, even when the attempt fails', async () => {
		const db = openDb(tempDbPath());
		const row = (fetchedAt: Date, pointId: string) => ({
			pointId,
			timeEpoch: fetchedAt.getTime() / 1000,
			dateBkk: '2026-12-12',
			fetchedAt,
			scheduledSlot: new Date(fetchedAt.getTime() - 5 * MINUTE),
			tempC: 30,
			humidity: 60,
			heatindexC: 33
		});
		const expired = new Date(start.getTime() - 24 * HOUR - 5 * MINUTE);
		db.insert(forecastHour)
			.values([
				row(expired, '1001'),
				{
					...row(new Date(expired.getTime() + 15 * MINUTE), '1003'),
					scheduledSlot: row(expired, '').scheduledSlot
				},
				row(new Date(start.getTime() - 23 * HOUR), '1002')
			])
			.run();
		const { deps } = await setUp(db, () => SERVER_ERROR);
		await runFetch(deps);

		expect(db.select({ pointId: forecastHour.pointId }).from(forecastHour).all()).toEqual([
			{ pointId: '1002' }
		]);
	});
});

describe('runFetchJob', () => {
	it('calls nothing when it starts an hour or more after the slot', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db);
		const lateClock = steppedClock(new Date(slot.getTime() + 90 * MINUTE));
		const results = await runFetchJob({ ...deps, clock: lateClock });
		expect(results).toEqual([]);
		expect(fake.requests).toHaveLength(0);
		expect(runs(db)).toEqual([]);
	});

	it('calls nothing when the slot already had four attempts', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(
			db,
			failing(() => SERVER_ERROR, PHITSANULOK)
		);
		await runFetchJob(deps);
		const before = fake.requests.length;
		const results = await runFetchJob({ ...deps, clock: steppedClock(start) });
		expect(results).toEqual([]);
		expect(fake.requests).toHaveLength(before);
		expect(runs(db)).toHaveLength(4);
	});

	it('retries only the failed Points until the Forecast Set is complete', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(
			db,
			failing((nth) => (nth <= 2 ? SERVER_ERROR : null), PHITSANULOK)
		);
		const results = await runFetchJob(deps);

		expect(results.map((r) => [r.attempt, r.status, r.forecastPoints, r.fetchedPoints])).toEqual([
			[1, 'partial', 125, 125],
			[2, 'partial', 125, 0],
			[3, 'ok', 126, 1]
		]);
		expect(fake.requests).toHaveLength(126 + 1 + 1);
		const [{ rows }] = db.select({ rows: count() }).from(forecastHour).all();
		expect(rows).toBe(126 * 3 * SAMPLE_HOURS_PER_DAY);
	});

	it('gives up after four attempts within the hour of the slot, keeping the partial set', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake, clock } = await setUp(
			db,
			failing(() => SERVER_ERROR, PHITSANULOK)
		);
		const results = await runFetchJob(deps);

		expect(results.map((r) => [r.attempt, r.status])).toEqual([
			[1, 'partial'],
			[2, 'partial'],
			[3, 'partial'],
			[4, 'partial']
		]);
		expect(fake.requests).toHaveLength(126 + 3);
		const starts = runs(db).map((r) => r.startedAt.getTime());
		for (let i = 1; i < starts.length; i++) {
			expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(15 * MINUTE);
		}
		expect(Math.max(...starts)).toBeLessThan(slot.getTime() + HOUR);
		expect(clock.now().getTime()).toBeLessThan(slot.getTime() + HOUR);
	});

	it('counts a malformed answer as a failed Point and asks for it again on the retry', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(
			db,
			failing((nth) => (nth === 1 ? { kind: 'malformed' } : null), PHITSANULOK)
		);
		const results = await runFetchJob(deps);
		expect(results.map((r) => r.status)).toEqual(['partial', 'ok']);
	});

	it('retries an attempt that got nothing and stops at once when the set is complete', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(db, (_, nth) => (nth === 1 ? SERVER_ERROR : { kind: 'sample' }));
		const results = await runFetchJob(deps);
		expect(results.map((r) => [r.status, r.forecastPoints])).toEqual([
			['failed', 0],
			['ok', 126]
		]);
		expect(runs(db).filter((r) => r.status === 'ok')).toHaveLength(1);
	});

	it('fetches nothing again when a later run finds the slot’s set complete', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db);
		await runFetchJob(deps);
		await runFetchJob(deps);
		expect(fake.requests).toHaveLength(126);
		expect(db.select().from(fetchRun).where(eq(fetchRun.attempt, 2)).all()[0]).toMatchObject({
			status: 'ok',
			forecastPoints: 126
		});
	});
});
