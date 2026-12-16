import { asc, count, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { points, type Point } from '../../reference/index.ts';
import { steppedClock } from '../clock.ts';
import { openDb, type Db } from '../db/client.ts';
import { fetchRun, forecastHour, historyHour } from '../db/schema.ts';
import { latestForecastSet } from '../forecast-set.ts';
import {
	FAKE_WEATHERAPI_KEY,
	QUOTA_EXCEEDED,
	startFakeWeatherApi,
	type FakeAnswer,
	type FakeWeatherApi,
	type Respond
} from '../testing/fake-weatherapi.ts';
import { OLD_KHET } from '../testing/old-khet.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { jobFailed, runFetch, runFetchJob, type FetchDeps } from './run-fetch.ts';
import { nextAttemptAt } from './policy.ts';
import type { Coordinates } from './provider.ts';
import { createWeatherApi, type PointAnswer, type WeatherApi } from './weatherapi.ts';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
// 18:00 Asia/Bangkok on 2026-12-13, which is 11:00 UTC.
const slot = new Date('2026-12-13T11:00:00Z');
const start = new Date('2026-12-13T11:02:00Z');
const PHITSANULOK = points.find((p) => p.dist_code === '6501')!;
const CHIANG_MAI = points.find((p) => p.dist_code === '5001')!;
const SAMPLE_HOURS_PER_DAY = 13;
/** The slot's yesterday in Asia/Bangkok, whose history every attempt of the slot completes. */
const YESTERDAY = '2026-12-12';

let closeFake: (() => Promise<void>) | undefined;
afterEach(async () => {
	await closeFake?.();
	closeFake = undefined;
	vi.restoreAllMocks();
});

type Asked = { endpoint: 'forecast' | 'history'; pointId: string; at: number; date?: string };

/** Runs the fetch against a fake WeatherAPI on a stepped clock, recording each request's time. */
async function setUp(
	db: Db,
	respond?: Respond,
	{ timeoutMs, startsAt = start }: { timeoutMs?: number; startsAt?: Date } = {}
) {
	const clock = steppedClock(startsAt);
	const fake = await startFakeWeatherApi({ now: clock.now, respond });
	closeFake = fake.close;
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const real = createWeatherApi({ key: FAKE_WEATHERAPI_KEY, baseUrl: fake.baseUrl, timeoutMs });
	const asked: Asked[] = [];
	const weatherApi: WeatherApi = {
		forecast(at, days) {
			asked.push({
				endpoint: 'forecast',
				pointId: pointAt(at).dist_code,
				at: clock.now().getTime()
			});
			return real.forecast(at, days);
		},
		history(at, date) {
			asked.push({
				endpoint: 'history',
				pointId: pointAt(at).dist_code,
				at: clock.now().getTime(),
				date
			});
			return real.history(at, date);
		}
	};
	const deps = { db, weatherApi, clock, slot, forecastDays: 2 };
	const logs = () => log.mock.calls.map((args) => args.join(' '));
	return { deps, clock, fake, asked, logs };
}

/** One attempt that the slot let start. */
async function ran(deps: FetchDeps) {
	const outcome = await runFetch(deps);
	if ('refused' in outcome) throw new Error(`the attempt was refused: ${outcome.refused}`);
	return outcome;
}

const pointAt = (at: Coordinates) => points.find((p) => p.lat === at.lat && p.lon === at.lon)!;

/**
 * Answers `answer` to the forecast requests of the listed Points, and the recorded sample to
 * every other request.
 */
const failing =
	(answer: (nth: number) => FakeAnswer | null, ...failingPoints: Point[]): Respond =>
	(at, nth, endpoint) =>
		(endpoint.name === 'forecast' && failingPoints.includes(pointAt(at)) && answer(nth)) || {
			kind: 'sample'
		};

/** The same for the history requests of the listed Points. */
const failingHistory =
	(answer: (nth: number) => FakeAnswer | null, ...failingPoints: Point[]): Respond =>
	(at, nth, endpoint) =>
		(endpoint.name === 'history' && failingPoints.includes(pointAt(at)) && answer(nth)) || {
			kind: 'sample'
		};

const forecastRequests = (fake: FakeWeatherApi) =>
	fake.requests.filter((r) => r.path === '/forecast.json');
const historyRequests = (fake: FakeWeatherApi) =>
	fake.requests.filter((r) => r.path === '/history.json');

/** The `history_hour` rows of each Point, by dist_code. */
const historyRows = (db: Db) => {
	const rows = new Map<string, number>();
	for (const { pointId } of db.select({ pointId: historyHour.pointId }).from(historyHour).all()) {
		rows.set(pointId, (rows.get(pointId) ?? 0) + 1);
	}
	return rows;
};

/** History rows of `date` for a Point, one per hour from 00:00 Asia/Bangkok, `hours` of them. */
const seedHistory = (db: Db, pointId: string, date: string, hours: number, tempC = 99) =>
	db
		.insert(historyHour)
		.values(
			Array.from({ length: hours }, (_, hour) => ({
				pointId,
				timeEpoch: Date.parse(`${date}T00:00:00+07:00`) / 1000 + hour * 3600,
				dateBkk: date,
				fetchedAt: new Date('2026-12-13T00:00:00Z'),
				tempC,
				humidity: 50,
				heatindexC: 0
			}))
		)
		.run();

const SERVER_ERROR: FakeAnswer = { kind: 'error', status: 500, code: 0, message: 'boom' };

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
	it('stores today and two forecast days for all 77 Points and records an ok Fetch Run', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db);
		const result = await ran(deps);

		expect(forecastRequests(fake)).toHaveLength(77);
		expect(forecastRequests(fake).every((r) => r.days === 3 && r.keyAccepted)).toBe(true);
		expect(result).toMatchObject({ id: 1, attempt: 1, status: 'ok', forecastPoints: 77 });
		expect(db.select().from(fetchRun).all()).toEqual([
			{
				id: 1,
				scheduledSlot: slot,
				attempt: 1,
				startedAt: start,
				finishedAt: expect.any(Date),
				status: 'ok',
				forecastPoints: 77,
				fetchedPoints: 77,
				historyPoints: 77,
				error: null
			}
		]);
		const [{ rows }] = db.select({ rows: count() }).from(forecastHour).all();
		expect(rows).toBe(77 * 3 * SAMPLE_HOURS_PER_DAY);
	});

	it.each([
		['ok', [], 77],
		['partial', [PHITSANULOK], 76],
		['failed', points, 0]
	] as const)(
		'counts current Points only, though the slot holds rows of 49 other khet: %s',
		async (status, failed, forecastPoints) => {
			const db = openDb(tempDbPath());
			db.insert(forecastHour)
				.values(
					Array.from({ length: 49 }, (_, i) => ({
						pointId: String(1002 + i),
						timeEpoch: slot.getTime() / 1000,
						dateBkk: '2026-12-13',
						fetchedAt: slot,
						scheduledSlot: slot,
						tempC: 37,
						humidity: 79,
						heatindexC: 0
					}))
				)
				.run();
			const { deps, fake } = await setUp(
				db,
				failing(() => SERVER_ERROR, ...failed)
			);
			const result = await ran(deps);

			expect(result).toMatchObject({ status, forecastPoints });
			expect(forecastRequests(fake)).toHaveLength(77);
		}
	);

	it('stores each hour with its Asia/Bangkok date, the attempt start as fetchedAt and the raw provider values', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(db);
		await ran(deps);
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

	it('starts requests at most 10 a second, forecast and history together', async () => {
		const db = openDb(tempDbPath());
		const { deps, asked } = await setUp(db);
		await ran(deps);
		expect(asked.map((r) => r.endpoint)).toEqual([
			...Array(77).fill('forecast'),
			...Array(77).fill('history')
		]);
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
		const result = await ran(deps);

		expect(result).toMatchObject({ status: 'partial', forecastPoints: 74 });
		const stored = storedPoints(db);
		expect(stored.size).toBe(74);
		for (const point of [first, second, third]) expect(stored.has(point.dist_code)).toBe(false);
		const failures = [
			`${first.dist_code}: HTTP 500 code 0: boom`,
			`${second.dist_code}: malformed response: no forecastday`,
			`${third.dist_code}: HTTP 400 code 1006: No location found matching parameter q`
		];
		const historyFailure = (failure: string) => failure.replace(': ', ` of ${YESTERDAY}: `);
		expect(logs()).toEqual([
			...failures.map((failure) => `fetch: point ${failure}`),
			...failures.map((failure) => `fetch: history point ${historyFailure(failure)}`)
		]);
		expect(logs().join('\n')).not.toContain(FAKE_WEATHERAPI_KEY);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(
			`3 points failed; first: point ${failures[0]}; 3 history points failed; first: history point ${historyFailure(failures[0])}`
		);
	});

	it('records a failed Fetch Run when no Point answers', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(db, () => SERVER_ERROR);
		const result = await ran(deps);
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
		const result = await ran(deps);

		expect(result).toMatchObject({ status: 'ok', forecastPoints: 77 });
		const phitsanulok = asked.filter(
			(r) => r.endpoint === 'forecast' && r.pointId === PHITSANULOK.dist_code
		);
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
		const result = await ran(deps);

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
		const { attempts: results } = await runFetchJob(deps);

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
		const { attempts: results } = await runFetchJob(deps);

		expect(fake.requests).toHaveLength(6);
		expect(historyRows(db).size).toBe(0);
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

	it('cuts off a request that hangs at its timeout and counts it as a failed Point', async () => {
		const db = openDb(tempDbPath());
		const { deps, logs } = await setUp(
			db,
			(_, __, endpoint) => (endpoint.name === 'forecast' ? { kind: 'hang' } : QUOTA_EXCEEDED),
			{ timeoutMs: 20 }
		);
		const result = await ran(deps);

		expect(result).toMatchObject({ status: 'failed', forecastPoints: 0, fetchedPoints: 0 });
		expect(logs()).toContain(`fetch: point ${points[0].dist_code}: request timed out after 20 ms`);
		expect(logs().filter((line) => line.endsWith('request timed out after 20 ms'))).toHaveLength(
			77
		);
		expect(logs().join('\n')).not.toContain(FAKE_WEATHERAPI_KEY);
	}, 30_000);

	it('asks nothing more once the attempt passes its 10-minute deadline, and leaves the rest to the retry', async () => {
		const db = openDb(tempDbPath());
		const { deps, clock, logs } = await setUp(db);
		const asked: string[] = [];
		const slowFailure = async (at: Coordinates): Promise<PointAnswer> => {
			asked.push(pointAt(at).dist_code);
			await clock.sleep(6 * MINUTE);
			return { kind: 'failed', message: 'HTTP 500' };
		};
		const result = await ran({
			...deps,
			weatherApi: { forecast: slowFailure, history: slowFailure }
		});

		expect(asked).toEqual([points[0].dist_code, points[1].dist_code]);
		expect(result).toMatchObject({ status: 'failed', stoppedBy: 'deadline' });
		expect(logs().at(-1)).toBe(
			`fetch: point ${points[2].dist_code}: not asked, the attempt passed its deadline`
		);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(
			`deadline passed, attempt stopped; point ${points[1].dist_code}: HTTP 500`
		);
		expect(nextAttemptAt({ slot, ...result })).not.toBeNull();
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
		await ran(deps);

		expect(db.select({ pointId: forecastHour.pointId }).from(forecastHour).all()).toEqual([
			{ pointId: '1002' }
		]);
	});

	it('deletes a Forecast Set when the attempt finishes 1 ms after its expiry', async () => {
		const timing = await setUp(openDb(tempDbPath()), () => SERVER_ERROR);
		await ran(timing.deps);
		const duration = timing.clock.now().getTime() - start.getTime();
		await closeFake?.();

		const fetchedAt = new Date(start.getTime() - 24 * HOUR + MINUTE);
		const finishedAt = fetchedAt.getTime() + 24 * HOUR + 1;
		const db = openDb(tempDbPath());
		db.insert(forecastHour)
			.values({
				pointId: '1001',
				timeEpoch: fetchedAt.getTime() / 1000,
				dateBkk: '2026-12-12',
				fetchedAt,
				scheduledSlot: new Date(fetchedAt.getTime() - 5 * MINUTE),
				tempC: 30,
				humidity: 60,
				heatindexC: 33
			})
			.run();
		const { deps, clock } = await setUp(db, () => SERVER_ERROR, {
			startsAt: new Date(finishedAt - duration)
		});
		await ran(deps);

		expect(clock.now().getTime()).toBe(finishedAt);
		expect(db.select().from(forecastHour).all()).toEqual([]);
	});

	describe('with rows of a khet that is no longer a Point', () => {
		const row = (pointId: string, fetchedAt: Date) => ({
			pointId,
			timeEpoch: slot.getTime() / 1000,
			dateBkk: '2026-12-13',
			fetchedAt,
			scheduledSlot: new Date(start.getTime() - 25 * HOUR),
			tempC: 30,
			humidity: 60,
			heatindexC: 33
		});
		const overADayOld = new Date(start.getTime() - 24 * HOUR - MINUTE);
		const afterFailedAttempt = async (rows: ReturnType<typeof row>[]) => {
			const db = openDb(tempDbPath());
			db.insert(forecastHour).values(rows).run();
			const { deps } = await setUp(db, () => SERVER_ERROR);
			await ran(deps);
			return db;
		};

		it('keeps a set the page still shows, though the khet was fetched over 24 hours ago', async () => {
			const fetchedAt = new Date(start.getTime() - 23 * HOUR);
			const db = await afterFailedAttempt([row(OLD_KHET, overADayOld), row('1001', fetchedAt)]);
			expect(latestForecastSet(db, () => start)?.fetchedAt).toEqual(fetchedAt);
		});

		it('deletes a set whose Points expired, though the khet was fetched later', async () => {
			const db = await afterFailedAttempt([
				row('1001', overADayOld),
				row(OLD_KHET, new Date(start.getTime() - 23.5 * HOUR))
			]);
			expect(db.select().from(forecastHour).all()).toEqual([]);
		});

		it('deletes a slot that holds only that khet once it is over 24 hours old', async () => {
			const db = await afterFailedAttempt([row(OLD_KHET, overADayOld)]);
			expect(db.select().from(forecastHour).all()).toEqual([]);
		});

		it('keeps a slot that holds only that khet while it is under 24 hours old', async () => {
			const db = await afterFailedAttempt([row(OLD_KHET, new Date(start.getTime() - 23 * HOUR))]);
			expect(db.select().from(forecastHour).all()).toHaveLength(1);
		});
	});
});

describe('runFetchJob', () => {
	it('calls nothing when it starts an hour or more after the slot', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db);
		const lateClock = steppedClock(new Date(slot.getTime() + 90 * MINUTE));
		const { attempts: results } = await runFetchJob({ ...deps, clock: lateClock });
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
		const { attempts: results } = await runFetchJob({ ...deps, clock: steppedClock(start) });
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
		const { attempts: results } = await runFetchJob(deps);

		expect(results.map((r) => [r.attempt, r.status, r.forecastPoints, r.fetchedPoints])).toEqual([
			[1, 'partial', 76, 76],
			[2, 'partial', 76, 0],
			[3, 'ok', 77, 1]
		]);
		expect(forecastRequests(fake)).toHaveLength(77 + 1 + 1);
		const [{ rows }] = db.select({ rows: count() }).from(forecastHour).all();
		expect(rows).toBe(77 * 3 * SAMPLE_HOURS_PER_DAY);
	});

	it('gives up after four attempts within the hour of the slot, keeping the partial set', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake, clock } = await setUp(
			db,
			failing(() => SERVER_ERROR, PHITSANULOK)
		);
		const { attempts: results } = await runFetchJob(deps);

		expect(results.map((r) => [r.attempt, r.status])).toEqual([
			[1, 'partial'],
			[2, 'partial'],
			[3, 'partial'],
			[4, 'partial']
		]);
		expect(forecastRequests(fake)).toHaveLength(77 + 3);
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
		const { attempts: results } = await runFetchJob(deps);
		expect(results.map((r) => r.status)).toEqual(['partial', 'ok']);
	});

	it('retries an attempt that got nothing and stops at once when the set is complete', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(db, (_, nth) => (nth === 1 ? SERVER_ERROR : { kind: 'sample' }));
		const { attempts: results } = await runFetchJob(deps);
		expect(results.map((r) => [r.status, r.forecastPoints])).toEqual([
			['failed', 0],
			['ok', 77]
		]);
		expect(runs(db).filter((r) => r.status === 'ok')).toHaveLength(1);
	});

	it('fetches nothing again when a later run finds the slot’s set and yesterday’s history complete', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db);
		await runFetchJob(deps);
		await runFetchJob(deps);
		expect(forecastRequests(fake)).toHaveLength(77);
		expect(historyRequests(fake)).toHaveLength(77);
		expect(db.select().from(fetchRun).where(eq(fetchRun.attempt, 2)).all()[0]).toMatchObject({
			status: 'ok',
			forecastPoints: 77
		});
	});

	it('runs one attempt at a time and at most four in all when two jobs run the slot at once', async () => {
		const path = tempDbPath();
		const db = openDb(path);
		const { deps, asked, logs } = await setUp(
			db,
			failing(() => SERVER_ERROR, PHITSANULOK)
		);
		const other = openDb(path);
		const [{ attempts: timer }, { attempts: manual }] = await Promise.all([
			runFetchJob(deps),
			runFetchJob({ ...deps, db: other, clock: steppedClock(start) })
		]);

		expect([...timer, ...manual].map((r) => r.attempt).sort()).toEqual([1, 2, 3, 4]);
		expect(runs(db).map((r) => r.status)).toEqual(['partial', 'partial', 'partial', 'partial']);
		const forecasts = asked.filter((a) => a.endpoint === 'forecast');
		expect(forecasts.filter((a) => a.pointId === PHITSANULOK.dist_code)).toHaveLength(4);
		expect(new Set(forecasts.map((a) => a.pointId)).size).toBe(77);
		expect(forecasts).toHaveLength(77 + 3);
		expect(logs()).toContain(
			'fetch: no attempt for the slot 2026-12-13T11:00:00.000Z at 2026-12-13T11:02:00.000Z: attempt 1, started at 2026-12-13T11:02:00.000Z, has not finished'
		);
	});

	it('waits out an unfinished attempt younger than the lease and takes over an older one', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake, logs } = await setUp(db);
		const late = new Date(slot.getTime() + 20 * MINUTE);
		const crashedAt = (ms: number) =>
			db
				.insert(fetchRun)
				.values({ scheduledSlot: slot, attempt: 1, startedAt: new Date(late.getTime() - ms) })
				.run();

		crashedAt(15 * MINUTE - 1000);
		expect((await runFetchJob({ ...deps, clock: steppedClock(late) })).attempts).toEqual([]);
		expect(fake.requests).toHaveLength(0);
		expect(logs()).toEqual([
			'fetch: no attempt for the slot 2026-12-13T11:00:00.000Z at 2026-12-13T11:20:00.000Z: attempt 1, started at 2026-12-13T11:05:01.000Z, has not finished'
		]);

		db.delete(fetchRun).run();
		crashedAt(15 * MINUTE);
		const { attempts: results } = await runFetchJob({ ...deps, clock: steppedClock(late) });
		expect(results.map((r) => [r.attempt, r.status])).toEqual([[2, 'ok']]);
		expect(runs(db).map((r) => [r.attempt, r.status])).toEqual([
			[1, null],
			[2, 'ok']
		]);
	});

	it('does not fail a job that the slot turned away after a failed attempt of its own', async () => {
		const db = openDb(tempDbPath());
		const { deps, logs } = await setUp(db, () => SERVER_ERROR);
		const timer = steppedClock(start);
		// While the job waits for its retry, another job's attempt starts and is still running.
		const clock = {
			now: timer.now,
			sleep: async (ms: number) => {
				if (ms >= 15 * MINUTE) {
					const retryAt = timer.now().getTime() + ms;
					db.insert(fetchRun)
						.values({ scheduledSlot: slot, attempt: 2, startedAt: new Date(retryAt - MINUTE) })
						.run();
				}
				await timer.sleep(ms);
			}
		};
		const job = await runFetchJob({ ...deps, clock });

		expect(job.attempts.map((r) => r.status)).toEqual(['failed']);
		expect(job.refused).toMatchObject({ refused: 'busy', attempt: 2 });
		expect(logs().at(-1)).toMatch(/: attempt 2, started at .*, has not finished$/);
		expect(jobFailed(job)).toBe(false);
		expect(jobFailed({ ...job, refused: null })).toBe(true);
	});

	it('counts an unfinished attempt toward the four, even after its lease', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake, logs } = await setUp(db);
		db.insert(fetchRun)
			.values(
				[1, 2, 3, 4].map((attempt) => ({
					scheduledSlot: slot,
					attempt,
					startedAt: new Date(slot.getTime())
				}))
			)
			.run();
		const late = steppedClock(new Date(slot.getTime() + 30 * MINUTE));
		expect(await runFetch({ ...deps, clock: late })).toEqual({
			refused: 'no-attempt-left',
			at: new Date(slot.getTime() + 30 * MINUTE)
		});
		expect((await runFetchJob({ ...deps, clock: late })).attempts).toEqual([]);
		expect(fake.requests).toHaveLength(0);
		expect(logs()).toEqual([
			'fetch: no attempt left for the slot 2026-12-13T11:00:00.000Z at 2026-12-13T11:30:00.000Z: it had 4 attempts'
		]);
	});
});

describe('runFetch history of yesterday', () => {
	it('asks every Point for yesterday’s history after the forecasts and appends its 24 hours', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db);
		const result = await ran(deps);

		expect(historyRequests(fake)).toHaveLength(77);
		expect(historyRequests(fake).every((r) => r.date === YESTERDAY && r.keyAccepted)).toBe(true);
		expect(result.historyPoints).toBe(77);
		expect([...new Set(historyRows(db).values())]).toEqual([24]);
		expect(historyRows(db).size).toBe(77);
		const [first] = db
			.select()
			.from(historyHour)
			.where(eq(historyHour.pointId, PHITSANULOK.dist_code))
			.orderBy(asc(historyHour.timeEpoch))
			.limit(1)
			.all();
		// 00:00 is outside the trimmed recording, so the fake answers the recorded 06:00 reading.
		expect(first).toEqual({
			pointId: PHITSANULOK.dist_code,
			timeEpoch: Date.parse('2026-12-12T00:00:00+07:00') / 1000,
			dateBkk: YESTERDAY,
			fetchedAt: start,
			tempC: 23.9,
			humidity: 92,
			heatindexC: 26.4
		});
	});

	it('asks only the Points whose yesterday has fewer than 24 hours, and keeps the hours it has', async () => {
		const db = openDb(tempDbPath());
		seedHistory(db, PHITSANULOK.dist_code, YESTERDAY, 24);
		seedHistory(db, CHIANG_MAI.dist_code, YESTERDAY, 23);
		seedHistory(db, CHIANG_MAI.dist_code, '2026-12-11', 24);
		const { deps, asked } = await setUp(db);
		const result = await ran(deps);

		const historyAsked = asked.filter((r) => r.endpoint === 'history').map((r) => r.pointId);
		expect(historyAsked).toHaveLength(76);
		expect(historyAsked).not.toContain(PHITSANULOK.dist_code);
		expect(historyAsked).toContain(CHIANG_MAI.dist_code);
		expect(result.historyPoints).toBe(76);
		const chiangMai = db
			.select({ tempC: historyHour.tempC })
			.from(historyHour)
			.where(eq(historyHour.pointId, CHIANG_MAI.dist_code))
			.orderBy(asc(historyHour.timeEpoch))
			.all()
			.map((row) => row.tempC);
		// 24 seeded hours of the day before, 23 seeded of yesterday, and the missing 23:00 appended.
		expect(chiangMai).toEqual([...Array(47).fill(99), 23.9]);
	});

	it('drops a history answer under 24 hours, logs it and leaves it to the next slot', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake, logs } = await setUp(
			db,
			failingHistory((nth) => (nth === 1 ? { kind: 'short' } : null), PHITSANULOK)
		);
		// The 06:00 slot of the same day, whose yesterday is the 18:00 slot's yesterday too.
		const morning = new Date(slot.getTime() - 12 * HOUR);
		const { attempts: results } = await runFetchJob({
			...deps,
			slot: morning,
			clock: steppedClock(new Date(morning.getTime() + 2 * MINUTE))
		});

		expect(results.map((r) => [r.status, r.historyPoints])).toEqual([['ok', 76]]);
		expect(historyRows(db).has(PHITSANULOK.dist_code)).toBe(false);
		const message = `history point 6501 of ${YESTERDAY}: 13 of 24 hours, dropped`;
		expect(logs()).toEqual([`fetch: ${message}`]);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(`1 history points failed; first: ${message}`);

		const before = fake.requests.length;
		const evening = await ran(deps);
		const later = fake.requests.slice(before).filter((r) => r.path === '/history.json');
		expect(later.map((r) => [pointAt(r.at).dist_code, r.date])).toEqual([['6501', YESTERDAY]]);
		expect(evening.historyPoints).toBe(1);
		expect(historyRows(db).get(PHITSANULOK.dist_code)).toBe(24);
	});

	it('asks a short Point again on the slot’s next attempt and appends no hour twice', async () => {
		const db = openDb(tempDbPath());
		const { deps, fake } = await setUp(db, (at, nth, endpoint) =>
			pointAt(at) === PHITSANULOK && nth === 1
				? endpoint.name === 'history'
					? { kind: 'short' }
					: SERVER_ERROR
				: { kind: 'sample' }
		);
		const { attempts: results } = await runFetchJob(deps);

		expect(results.map((r) => [r.status, r.historyPoints])).toEqual([
			['partial', 76],
			['ok', 1]
		]);
		expect(historyRequests(fake)).toHaveLength(77 + 1);
		expect(historyRows(db).get(PHITSANULOK.dist_code)).toBe(24);
		await ran({ ...deps, clock: steppedClock(new Date(start.getTime() + 40 * MINUTE)) });
		expect(historyRequests(fake)).toHaveLength(77 + 1);
		const [{ rows }] = db.select({ rows: count() }).from(historyHour).all();
		expect(rows).toBe(77 * 24);
	});

	it('drops an answer that has 24 hours only by counting another day', async () => {
		const db = openDb(tempDbPath());
		const { deps, logs } = await setUp(db);
		const midnight = Date.parse(`${YESTERDAY}T00:00:00+07:00`) / 1000;
		const hour = (epoch: number) => ({ timeEpoch: epoch, tempC: 30, humidity: 60, heatindexC: 33 });
		const weatherApi: WeatherApi = {
			forecast: deps.weatherApi.forecast,
			history: async (at) =>
				pointAt(at) === PHITSANULOK
					? {
							kind: 'hours',
							hours: [
								...Array.from({ length: 23 }, (_, h) => hour(midnight + h * 3600)),
								hour(midnight + 23 * 3600 - 3600),
								hour(midnight + 24 * 3600)
							]
						}
					: {
							kind: 'hours',
							hours: Array.from({ length: 24 }, (_, h) => hour(midnight + h * 3600))
						}
		};
		const result = await ran({ ...deps, weatherApi });
		expect(result.historyPoints).toBe(76);
		expect(historyRows(db).has(PHITSANULOK.dist_code)).toBe(false);
		expect(logs()).toEqual([`fetch: history point 6501 of ${YESTERDAY}: 23 of 24 hours, dropped`]);
	});

	it('logs a failed history Point apart from a failed forecast Point, and retries for the forecast only', async () => {
		const db = openDb(tempDbPath());
		const { deps, logs } = await setUp(db, (at) =>
			pointAt(at) === CHIANG_MAI ? SERVER_ERROR : { kind: 'sample' }
		);
		const { attempts: results } = await runFetchJob(deps);
		expect(results.map((r) => [r.status, r.historyPoints])).toEqual([
			['partial', 76],
			['partial', 0],
			['partial', 0],
			['partial', 0]
		]);
		expect(logs().slice(0, 2)).toEqual([
			'fetch: point 5001: HTTP 500 code 0: boom',
			`fetch: history point 5001 of ${YESTERDAY}: HTTP 500 code 0: boom`
		]);
		const [run] = db.select().from(fetchRun).orderBy(asc(fetchRun.id)).limit(1).all();
		expect(run.error).toBe(
			`1 points failed; first: point 5001: HTTP 500 code 0: boom; 1 history points failed; first: history point 5001 of ${YESTERDAY}: HTTP 500 code 0: boom`
		);
	});

	it('makes no retry when only history failed', async () => {
		const db = openDb(tempDbPath());
		const { deps } = await setUp(
			db,
			failingHistory(() => SERVER_ERROR, CHIANG_MAI)
		);
		const { attempts: results } = await runFetchJob(deps);
		expect(results.map((r) => [r.status, r.forecastPoints, r.historyPoints])).toEqual([
			['ok', 77, 76]
		]);
	});

	it('stops the whole attempt on HTTP 403 code 2007 in history, keeping the history it got and the status of the set', async () => {
		const db = openDb(tempDbPath());
		const sixth = points[5];
		const { deps, fake } = await setUp(
			db,
			failingHistory(() => QUOTA_EXCEEDED, sixth)
		);
		const { attempts: results } = await runFetchJob(deps);

		expect(forecastRequests(fake)).toHaveLength(77);
		expect(historyRequests(fake)).toHaveLength(6);
		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({
			status: 'ok',
			forecastPoints: 77,
			historyPoints: 5,
			stoppedBy: 'quota'
		});
		expect(historyRows(db).size).toBe(5);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(
			`quota exceeded, attempt stopped; history point ${sixth.dist_code} of ${YESTERDAY}: HTTP 403 code 2007: API key has exceeded calls per month quota.`
		);
	});

	it('makes no retry after HTTP 403 code 2007 in history, and keeps a partial set partial', async () => {
		const db = openDb(tempDbPath());
		const [first, second] = points;
		const { deps, fake } = await setUp(db, (at, _nth, endpoint) => {
			if (endpoint.name === 'forecast' && pointAt(at) === first) return SERVER_ERROR;
			if (endpoint.name === 'history' && pointAt(at) === second) return QUOTA_EXCEEDED;
			return { kind: 'sample' };
		});
		const { attempts: results } = await runFetchJob(deps);

		expect(results.map((r) => [r.attempt, r.status, r.forecastPoints, r.stoppedBy])).toEqual([
			[1, 'partial', 76, 'quota']
		]);
		expect(forecastRequests(fake)).toHaveLength(77);
		expect(historyRequests(fake)).toHaveLength(2);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toMatch(/^quota exceeded, attempt stopped; history point /);
	});

	it('shares the five waits on 429 between forecast and history requests', async () => {
		const db = openDb(tempDbPath());
		const [a, b, c] = points;
		const { deps, asked } = await setUp(db, (at, nth) =>
			[a, b, c].includes(pointAt(at)) && nth === 1
				? { kind: 'rate-limited', retryAfterS: 1 }
				: { kind: 'sample' }
		);
		const result = await ran(deps);

		// Three waits in the forecasts, two in history, and the sixth 429 stops the attempt.
		expect(result).toMatchObject({ status: 'ok', historyPoints: 2, stoppedBy: 'rate-limit' });
		expect(asked.filter((r) => r.endpoint === 'history')).toHaveLength(2 * 2 + 1);
	});

	it('leaves history alone when it deletes expired Forecast Sets', async () => {
		const db = openDb(tempDbPath());
		const longAgo = new Date(start.getTime() - 30 * 24 * HOUR);
		db.insert(forecastHour)
			.values({
				pointId: '1001',
				timeEpoch: longAgo.getTime() / 1000,
				dateBkk: '2026-11-13',
				fetchedAt: longAgo,
				scheduledSlot: longAgo,
				tempC: 30,
				humidity: 60,
				heatindexC: 33
			})
			.run();
		seedHistory(db, '1001', '2026-11-12', 24);
		const { deps } = await setUp(db, () => SERVER_ERROR);
		await ran(deps);

		expect(db.select({ rows: count() }).from(forecastHour).all()).toEqual([{ rows: 0 }]);
		expect(historyRows(db)).toEqual(new Map([['1001', 24]]));
	});
});
