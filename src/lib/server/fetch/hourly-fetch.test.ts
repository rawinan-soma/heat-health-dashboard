import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { points } from '../../reference/index.ts';
import { hourlySlotAt } from '../bangkok-time.ts';
import { steppedClock, type Clock } from '../clock.ts';
import { loadDashboard } from '../dashboard.ts';
import { openDb, type Db } from '../db/client.ts';
import { hourlyFetchRun, pointFetch, pointHour } from '../db/schema.ts';
import {
	FAKE_TMD_TOKEN,
	startFakeTmd,
	type FakeTmd,
	type FakeTmdAnswer,
	type FakeTmdRange,
	type FakeTmdRequest,
	type RespondTmd
} from '../testing/fake-tmd.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { jobFailed, runHourlyFetchJob, type HourlyFetchJob } from './hourly-fetch.ts';
import { holdsLease, inAttemptOrder, REQUEST_TIMEOUT_MS } from './hourly-policy.ts';
import { createTmdApi } from './tmd.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** An instant of 2026-12-16 in Asia/Bangkok, or of the day `dayOffset` days later. */
const bkk = (time: string, dayOffset = 0) =>
	new Date(Date.parse(`2026-12-16T${time}+07:00`) + dayOffset * 24 * 60 * MINUTE);
const after = (instant: Date, ms: number) => new Date(instant.getTime() + ms);

/** The Points that the first attempt of the 10:00 slot asks for first. */
const [first, second, third] = inAttemptOrder(points, bkk('10:00:00'), 1);
const isFor = (request: FakeTmdRequest, point: (typeof points)[number]) =>
	request.endpoint === 'hourly' && request.at.lat === point.lat && request.at.lon === point.lon;
const error500: FakeTmdAnswer = { kind: 'error', status: 500, message: 'boom' };
const sample: FakeTmdAnswer = { kind: 'sample' };

const fakes: FakeTmd[] = [];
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

/** A process of its own: its TMD client, and so its rate limiter, is new. */
async function newProcess(options: {
	clock: Clock;
	respond?: RespondTmd;
	range?: FakeTmdRange;
	token?: string;
	timeoutMs?: number;
}) {
	const { clock, respond, range, token = FAKE_TMD_TOKEN, timeoutMs } = options;
	const fake = await startFakeTmd({ now: clock.now, respond, range });
	fakes.push(fake);
	const tmd = createTmdApi({ token, baseUrl: fake.baseUrl, clock, timeoutMs });
	const start = (): Promise<HourlyFetchJob> =>
		runHourlyFetchJob({ db, tmd, clock, slot: hourlySlotAt(clock.now()) });
	return { start, requests: fake.requests };
}

/** Runs one job that starts at `at`, on a clock that moves only when the job waits. */
async function fetchAt(at: Date, options: Partial<Parameters<typeof newProcess>[0]> = {}) {
	const { start, requests } = await newProcess({ clock: steppedClock(at), ...options });
	const job = await start();
	return { ...job, failed: jobFailed(job), requests };
}

const runs = () => db.select().from(hourlyFetchRun).orderBy(asc(hourlyFetchRun.id)).all();
const fetches = () =>
	new Map(
		db
			.select()
			.from(pointFetch)
			.all()
			.map((row) => [row.pointId, row])
	);
/** The stored temperatures of a Point by Asia/Bangkok hour, such as `2026-12-16 13`. */
function temps(point = first): Map<string, number> {
	const rows = db
		.select()
		.from(pointHour)
		.where(eq(pointHour.pointId, point.dist_code))
		.orderBy(asc(pointHour.timeEpoch))
		.all();
	return new Map(
		rows.map(({ timeEpoch, dateBkk, tempC }) => {
			const hour = new Date((timeEpoch + 7 * 3600) * 1000).getUTCHours();
			return [`${dateBkk} ${String(hour).padStart(2, '0')}`, tempC];
		})
	);
}
const askedPoints = (requests: FakeTmdRequest[]) =>
	points
		.filter((point) => requests.some((request) => isFor(request, point)))
		.map((p) => p.dist_code);

describe('one fetch', () => {
	it('stores today to two days ahead for all 77 Points and records the run', async () => {
		const { requests, failed } = await fetchAt(bkk('10:07:30'));
		expect(failed).toBe(false);
		expect(requests).toHaveLength(1 + 2 * 77);
		expect(runs()).toEqual([
			expect.objectContaining({
				scheduledSlot: bkk('10:00:00'),
				attempt: 1,
				startedAt: bkk('10:07:30'),
				status: 'ok',
				slotPoints: 77,
				fetchedPoints: 77,
				error: null
			})
		]);
		for (const point of points) {
			const hours = [...temps(point).keys()];
			expect(hours).toHaveLength(16 + 24 + 24);
			expect([hours[0], hours.at(-1)]).toEqual(['2026-12-16 08', '2026-12-18 23']);
		}
		expect(logs).toEqual(['fetch: run 1 attempt 1 ok, 77 of 77 points, 77 fetched']);
	});

	it('keeps temperature and humidity only, without a heat index of the provider', async () => {
		await fetchAt(bkk('10:00:00'));
		expect(db.select().from(pointHour).limit(1).all()).toEqual([
			{
				pointId: expect.any(String),
				timeEpoch: bkk('08:00:00').getTime() / 1000,
				dateBkk: '2026-12-16',
				tempC: 28.15,
				humidity: 76.6
			}
		]);
	});

	it.each([
		['10:00:00', '10:00:00'],
		['10:47:59', '10:00:00'],
		['00:20:00', '00:00:00'],
		['23:20:00', '23:00:00']
	])('started at %s belongs to the slot of %s and asks from that day', async (time, slot) => {
		const { requests } = await fetchAt(bkk(time));
		expect(runs()[0].scheduledSlot).toEqual(bkk(slot));
		expect(requests[1]).toMatchObject({ date: '2026-12-16' });
	});
});

describe('the Current Forecast', () => {
	const from = (hour: string): FakeTmdRange => ({
		min: `2026-12-16T${hour}:00:00+07:00`,
		max: '2026-12-19T07:00:00+07:00'
	});
	const warmer =
		(tempOffsetC: number): RespondTmd =>
		() => ({ kind: 'sample', tempOffsetC });

	it('keeps the afternoon when a later fetch starts at 19:00', async () => {
		await fetchAt(bkk('10:00:00'));
		const before = temps();
		await fetchAt(bkk('19:00:00'), { range: from('19'), respond: warmer(-3) });
		const now = temps();
		for (const [hour, tempC] of before) {
			expect([hour, now.get(hour)]).toEqual([
				hour,
				hour < '2026-12-16 19' ? tempC : expect.closeTo(tempC - 3, 5)
			]);
		}
		expect(now.size).toBe(before.size);
	});

	it.each([2, -2])('takes the afternoon of a noon fetch that moves it by %i °C', async (offset) => {
		await fetchAt(bkk('10:00:00'));
		const before = temps();
		await fetchAt(bkk('12:00:00'), { range: from('12'), respond: warmer(offset) });
		expect(temps().get('2026-12-16 11')).toBe(before.get('2026-12-16 11'));
		expect(temps().get('2026-12-16 14')).toBeCloseTo(before.get('2026-12-16 14')! + offset, 5);
	});

	it.each([
		['08', 16],
		['21', 3]
	])(
		'keeps every hour of a past day for good, as History: from %s:00 it has only %i of 24',
		async (hour, count) => {
			const pastDay = () =>
				points.map((point) => [...temps(point)].filter(([key]) => key.startsWith('2026-12-16')));
			await fetchAt(bkk(`${hour}:00:00`), { range: from(hour) });
			await fetchAt(bkk('22:00:00'), { range: from('22'), respond: warmer(1) });
			const day = pastDay();
			expect(day.map((hours) => hours.length)).toEqual(points.map(() => count));
			for (const dayOffset of [1, 2, 40]) {
				await fetchAt(bkk('00:00:00', dayOffset), { respond: warmer(5) });
				expect(pastDay()).toEqual(day);
			}
		}
	);

	it('rejects an answer with an hour of a day it did not ask for, such as a past day', async () => {
		await fetchAt(bkk('10:00:00'));
		const before = temps();
		const forecasts = [{ time: '2026-12-16T13:00:00+07:00', data: { tc: 50, rh: 50 } }];
		await fetchAt(bkk('10:00:00', 1), {
			respond: (request) =>
				isFor(request, first)
					? { kind: 'body', body: { WeatherForecasts: [{ location: {}, forecasts }] } }
					: sample
		});
		expect(temps()).toEqual(before);
		expect(runs().at(-1)?.error).toContain('an hour outside the requested days');
	});
});

describe('a Point that fails', () => {
	it.each([
		['nothing', 1],
		['half the body', 1],
		['nothing', 2],
		['half the body', 2]
	] as const)(
		'keeps its values and its age when the connection drops after %s on request %i',
		async (dropped, failing) => {
			await fetchAt(bkk('10:00:00'));
			const before = { hours: temps(), fetch: fetches().get(first.dist_code) };
			const { failed } = await fetchAt(bkk('11:00:00'), {
				respond: (request) =>
					isFor(request, first) &&
					request.endpoint === 'hourly' &&
					(request.duration === 48) === (failing === 1)
						? { kind: 'drop', after: dropped }
						: { kind: 'sample', tempOffsetC: 4 }
			});
			expect(failed).toBe(false);
			expect(temps()).toEqual(before.hours);
			expect(fetches().get(first.dist_code)).toEqual(before.fetch);
			expect(temps(second).get('2026-12-16 13')).not.toBe(before.hours.get('2026-12-16 13'));
			expect(fetches().get(second.dist_code)?.scheduledSlot).toEqual(bkk('11:00:00'));
			expect(runs().at(-1)).toMatchObject({ status: 'partial', slotPoints: 76 });
			expect(runs().at(-1)?.error).toMatch(
				new RegExp(`^1 failed; first: point ${first.dist_code}: request failed: `)
			);
		}
	);

	it('counts its age from its own last success, not from the attempt', async () => {
		const clock = steppedClock(bkk('10:00:00'));
		await fetchAt(bkk('10:00:00'), {
			clock,
			respond: (request) => {
				void clock.sleep(SECOND);
				return isFor(request, first) && clock.now() < bkk('10:05:00') ? error500 : sample;
			}
		});
		const [one, two] = [first, second].map((p) => fetches().get(p.dist_code)!.fetchedAt);
		expect(two).toEqual(bkk('10:00:04'));
		expect(one).toEqual(after(runs()[0].finishedAt!, 5 * MINUTE + 3 * SECOND));
	});

	it('fails when every request succeeds but holds no hour, so its old values still expire', async () => {
		await fetchAt(bkk('10:00:00'));
		const before = fetches().get(first.dist_code);
		await fetchAt(bkk('11:00:00'), {
			respond: (request) =>
				isFor(request, first)
					? { kind: 'body', body: { WeatherForecasts: [{ location: {}, forecasts: [] }] } }
					: sample
		});
		expect(fetches().get(first.dist_code)).toEqual(before);
		expect(runs().at(-1)?.error).toContain(`point ${first.dist_code}: TMD sent no hours`);
	});

	it('succeeds when only the last day has no hour yet', async () => {
		const range = { min: '2026-12-16T08:00:00+07:00', max: '2026-12-18T00:00:00+07:00' };
		const { requests } = await fetchAt(bkk('10:00:00'), {
			range,
			respond: (request) =>
				request.endpoint === 'hourly' && request.duration === 24
					? { kind: 'body', body: { WeatherForecasts: [{ location: {}, forecasts: [] }] } }
					: sample
		});
		expect(requests).toHaveLength(155);
		expect(runs()).toEqual([expect.objectContaining({ status: 'ok' })]);
	});

	it('succeeds when the last hours of the range come with "data":[], as on 2026-12-21', async () => {
		const range = { min: '2026-12-16T14:00:00+07:00', max: '2026-12-19T13:00:00+07:00' };
		const empty = (time: string) => time >= '2026-12-19T12';
		const { failed } = await fetchAt(bkk('04:00:00', 1), {
			range,
			respond: () => ({ kind: 'sample', empty })
		});
		expect(failed).toBe(false);
		expect(runs()).toEqual([
			expect.objectContaining({ status: 'ok', fetchedPoints: 77, error: null })
		]);
		const perDay = Map.groupBy(temps().keys(), (hour) => hour.slice(0, 10));
		expect([...perDay].map(([day, hours]) => [day, hours.length])).toEqual([
			['2026-12-17', 24],
			['2026-12-18', 24],
			['2026-12-19', 12]
		]);
		// The next day at 03:59 no Point has expired, and 12-19 is tomorrow.
		const { national, forecast } = loadDashboard(db, () => bkk('03:59:00', 2), 1);
		expect([national, ...forecast]).toEqual([
			{ date: '2026-12-18', reading: expect.objectContaining({ riskLevel: expect.any(String) }) },
			{
				date: '2026-12-19',
				reading: expect.objectContaining({ coveredUntil: 11 }),
				source: 'tmd'
			}
		]);
	});
});

describe('an hour with a value no weather has', () => {
	const absurdAt13: FakeTmdAnswer = {
		kind: 'sample',
		tempOffsetC: 2,
		data: (time) => (time === '2026-12-16T13:00:00+07:00' ? { tc: 500 } : undefined)
	};

	it('leaves the stored value of that hour, while the other hours are updated', async () => {
		await fetchAt(bkk('10:00:00'));
		const before = temps();
		await fetchAt(bkk('11:00:00'), { respond: () => absurdAt13 });
		const now = temps();
		expect([...now.keys()]).toEqual([...before.keys()]);
		for (const [hour, tempC] of before) {
			expect([hour, now.get(hour)]).toEqual([
				hour,
				hour === '2026-12-16 13' ? tempC : expect.closeTo(tempC + 2, 5)
			]);
		}
	});

	it('leaves only its Province without a value today, when none was stored', async () => {
		const now = () => bkk('10:30:00');
		const { requests, failed } = await fetchAt(bkk('10:00:00'), {
			respond: (request) => (isFor(request, first) ? absurdAt13 : sample)
		});
		expect(failed).toBe(false);
		expect(requests).toHaveLength(1 + 2 * 77);
		expect(runs()).toEqual([
			expect.objectContaining({ status: 'ok', slotPoints: 77, fetchedPoints: 77, error: null })
		]);
		const { provinces, national } = loadDashboard(db, now, 1);
		expect(provinces).toHaveLength(77);
		for (const { provCode, reading } of provinces) {
			expect([provCode, reading?.provinceHeatIndex]).toEqual([
				provCode,
				provCode === first.prov_code ? undefined : 38.2
			]);
		}
		expect(national.reading).toMatchObject({ nationalHeatIndex: 38.2, riskLevel: 'warning' });
	});

	it('fails a Point whose every hour has one, so its old values still expire', async () => {
		await fetchAt(bkk('10:00:00'));
		const before = { hours: temps(), fetch: fetches().get(first.dist_code) };
		await fetchAt(bkk('11:00:00'), {
			respond: (request) =>
				isFor(request, first) ? { kind: 'sample', data: () => ({ rh: 200 }) } : sample
		});
		expect(temps()).toEqual(before.hours);
		expect(fetches().get(first.dist_code)).toEqual(before.fetch);
		expect(runs().at(-1)).toMatchObject({ status: 'partial', slotPoints: 76 });
	});
});

describe('the attempts of a slot', () => {
	it('ask only for the missing Points, five minutes after the attempt before ended', async () => {
		const failing = [first, third];
		const { requests } = await fetchAt(bkk('10:00:00'), {
			respond: (request) =>
				request.receivedAt < bkk('10:05:00') && failing.some((point) => isFor(request, point))
					? error500
					: sample
		});
		const [one, two] = runs();
		expect(runs()).toHaveLength(2);
		expect([one.status, one.slotPoints, one.fetchedPoints]).toEqual(['partial', 75, 75]);
		expect([two.status, two.slotPoints, two.fetchedPoints]).toEqual(['ok', 77, 2]);
		expect(two.startedAt).toEqual(after(one.finishedAt!, 5 * MINUTE));
		const retry = requests.filter((request) => request.receivedAt >= two.startedAt);
		expect(retry).toHaveLength(1 + 2 * 2);
		expect(askedPoints(retry)).toEqual(failing.map((p) => p.dist_code));
	});

	it('are three at most, and a job whose last one got nothing fails', async () => {
		const { failed, requests } = await fetchAt(bkk('10:00:00'), {
			respond: ({ endpoint }) => (endpoint === 'range' ? sample : error500)
		});
		expect(failed).toBe(true);
		expect(runs().map((run) => [run.attempt, run.status])).toEqual([
			[1, 'failed'],
			[2, 'failed'],
			[3, 'failed']
		]);
		expect(requests).toHaveLength(3 * (1 + 77));
		const again = await fetchAt(bkk('10:40:00'));
		expect(again).toMatchObject({ attempts: [], failed: false, requests: [] });
		expect(logs.at(-1)).toContain('it had 3 attempts');
	});

	it.each<[string, Parameters<typeof newProcess>[0]['respond'], FakeTmdRange | undefined]>([
		['its range check fails', () => error500, undefined],
		[
			'TMD has none of the three days',
			undefined,
			{ min: '2026-12-10T08:00:00+07:00', max: '2026-12-13T07:00:00+07:00' }
		]
	])('fail, and are tried again, when %s', async (_, respond, range) => {
		const { failed, requests } = await fetchAt(bkk('10:00:00'), { respond, range });
		expect(failed).toBe(true);
		expect(requests).toHaveLength(3);
		expect(runs()).toEqual(
			[1, 2, 3].map((attempt) => expect.objectContaining({ attempt, status: 'failed' }))
		);
		expect(runs()[0].error).toContain('available range: ');
	});

	it('keep the Points the slot has when a later range check fails', async () => {
		const { failed } = await fetchAt(bkk('10:00:00'), {
			respond: (request, nth) =>
				(request.endpoint === 'range' && nth > 1) || isFor(request, first) ? error500 : sample
		});
		expect(failed).toBe(false);
		expect(runs().map((run) => [run.status, run.slotPoints, run.fetchedPoints])).toEqual([
			['partial', 76, 76],
			['partial', 76, 0],
			['partial', 76, 0]
		]);
	});

	it('are made though the timer wakes a millisecond early', async () => {
		const clock = steppedClock(bkk('10:00:00'));
		const early: Clock = {
			now: clock.now,
			sleep: (ms) => clock.sleep(ms > 1 ? ms - 1 : ms)
		};
		await fetchAt(bkk('10:00:00'), { clock: early, respond: () => error500 });
		expect(runs()).toHaveLength(3);
	});

	it.each([
		['10:48:00.000', 1],
		['10:48:00.001', 0],
		['10:59:59.999', 0]
	])('that would start at %s: %i', async (time, count) => {
		const { failed, requests } = await fetchAt(bkk(time));
		expect(failed).toBe(false);
		expect(runs()).toHaveLength(count);
		expect(requests.length > 0).toBe(count === 1);
		if (count === 0) expect(logs.at(-1)).toContain('too late for an attempt to end before');
	});

	it.each([
		['10:43:00.000', 2],
		['10:43:00.001', 1]
	])('retry one that ended at %s only by minute 48: %i in all', async (time, count) => {
		const { failed } = await fetchAt(bkk(time), { respond: () => error500 });
		expect(runs()).toHaveLength(count);
		expect(failed).toBe(true);
	});

	it('fail the job when it wakes too late for the retry it waited for', async () => {
		const clock = steppedClock(bkk('10:43:00'));
		const late: Clock = { now: clock.now, sleep: (ms) => clock.sleep(ms + 1) };
		const { failed, refused } = await fetchAt(bkk('10:43:00'), {
			clock: late,
			respond: () => error500
		});
		expect(refused).toMatchObject({ refused: 'outside-window' });
		expect(failed).toBe(true);
	});

	it('are not made once the slot has every Point', async () => {
		await fetchAt(bkk('10:00:00'));
		const again = await fetchAt(bkk('10:30:00'));
		expect(again).toMatchObject({ attempts: [], failed: false, requests: [] });
		expect(runs()).toHaveLength(1);
		expect(logs.at(-1)).toContain('it has every point');
	});
});

describe('two jobs on one slot', () => {
	it('do not run at once: the second is turned away while the first asks', async () => {
		const clock = steppedClock(bkk('10:00:00'));
		const manual = await newProcess({ clock });
		let second: Promise<HourlyFetchJob> | undefined;
		const timer = await newProcess({
			clock,
			respond: ({ endpoint }) => {
				if (endpoint === 'hourly') second ??= manual.start();
				return sample;
			}
		});
		const job = await timer.start();
		expect(job.attempts).toHaveLength(1);
		expect(await second).toMatchObject({ attempts: [], refused: { refused: 'busy', attempt: 1 } });
		expect(jobFailed((await second)!)).toBe(false);
		expect(manual.requests).toEqual([]);
		expect(logs[0]).toBe(
			`fetch: no attempt for the slot ${bkk('10:00:00').toISOString()} at ${bkk('10:00:00').toISOString()}: attempt 1, started at ${bkk('10:00:00').toISOString()}, has not finished`
		);
	});

	it.each([
		[5 * MINUTE - 1, 1],
		[5 * MINUTE, 2]
	])('share the five minutes after an attempt: a manual run %i ms later', async (ms, count) => {
		const clock = steppedClock(bkk('10:00:00'));
		const killedWhileWaiting: Clock = { now: clock.now, sleep: () => new Promise(() => {}) };
		const timer = await newProcess({ clock: killedWhileWaiting, respond: () => error500 });
		void timer.start();
		await vi.waitFor(() => expect(runs()[0]?.finishedAt).toBeTruthy());

		const manual = await fetchAt(after(runs()[0].finishedAt!, ms));
		expect(runs()).toHaveLength(count);
		expect(manual.requests.length > 0).toBe(count === 2);
		if (count === 1)
			expect(logs.at(-1)).toContain('the next may start at 2026-12-16T03:05:00.000Z');
	});

	it('promise no later start when the five minutes end after minute 48', async () => {
		const clock = steppedClock(bkk('10:40:00'));
		await fetchAt(bkk('10:40:00'), {
			clock,
			respond: () => {
				void clock.sleep(4 * MINUTE);
				return error500;
			}
		});
		const manual = await fetchAt(bkk('10:46:00'));
		expect(manual).toMatchObject({ attempts: [], failed: false, requests: [] });
		expect(logs.at(-1)).toContain('too late for an attempt to end before the next slot');
	});
});

describe('a job that wakes too late for its retry, after another job took the slot over', () => {
	/** A job whose first attempt fails at 10:43. `meanwhile` runs at 10:48, before it wakes 1 s late. */
	async function wakesLate(clock: Clock, meanwhile: () => Promise<unknown>) {
		const late: Clock = {
			now: clock.now,
			sleep: async (ms) => {
				await clock.sleep(ms);
				await meanwhile();
				await clock.sleep(SECOND);
			}
		};
		return fetchAt(bkk('10:43:00'), { clock: late, respond: () => error500 });
	}

	it('is told that the other attempt is still running, and exits 0', async () => {
		const clock = steppedClock(bkk('10:43:00'));
		const other = await newProcess({ clock, respond: () => ({ kind: 'hang' }) });
		const { failed, refused } = await wakesLate(clock, async () => {
			void other.start().catch(() => {});
		});
		expect(refused).toMatchObject({ refused: 'busy', attempt: 2 });
		expect(logs.at(-1)).toContain('attempt 2, started at 2026-12-16T03:48:00.000Z, has not');
		expect(failed).toBe(false);
	});

	it('exits 0 when the other attempt has failed too: the other job reports that', async () => {
		const clock = steppedClock(bkk('10:43:00'));
		const other = await newProcess({ clock, respond: () => error500 });
		let otherJob: HourlyFetchJob | undefined;
		const { failed, refused } = await wakesLate(clock, async () => {
			otherJob = await other.start();
		});
		expect(jobFailed(otherJob!)).toBe(true);
		expect(refused).toMatchObject({ refused: 'outside-window' });
		expect(failed).toBe(false);
	});
});

describe('an attempt that never ends', () => {
	it.each([
		['10:11:59.999', 0],
		['10:12:00.000', 2]
	])('holds its slot for 12 minutes and counts: a job at %s makes %i', async (time, count) => {
		const killed = await newProcess({
			clock: steppedClock(bkk('10:00:00')),
			respond: () => ({ kind: 'hang' })
		});
		void killed.start().catch(() => {});
		const { attempts } = await fetchAt(bkk(time), { respond: () => error500 });
		expect(attempts.map((a) => a.attempt)).toEqual([2, 3].slice(0, count));
		expect(runs()[0].status).toBe(null);
	});

	it('leaves two attempts to the slot, whichever jobs make them', async () => {
		const killed = await newProcess({
			clock: steppedClock(bkk('10:00:00')),
			respond: () => ({ kind: 'hang' })
		});
		void killed.start().catch(() => {});
		await fetchAt(bkk('10:12:00'), { respond: () => error500 });
		const { attempts, refused } = await fetchAt(bkk('10:40:00'));
		expect({ attempts, refused }).toMatchObject({
			attempts: [],
			refused: { refused: 'no-attempt-left' }
		});
	});

	it('does not block the next slot, and stores nothing when it wakes up in it', async () => {
		await fetchAt(bkk('09:00:00'));
		const clock = steppedClock(bkk('10:48:00'));
		const { start, requests } = await newProcess({
			clock,
			timeoutMs: 300,
			respond: (request) =>
				request.endpoint === 'range' || isFor(request, first)
					? { kind: 'sample', tempOffsetC: -9 }
					: { kind: 'hang' }
		});
		const suspended = start();
		await vi.waitFor(() => expect(requests).toHaveLength(1 + 2 + 1));
		await clock.sleep(12 * MINUTE);
		await fetchAt(bkk('11:00:00'), { respond: () => ({ kind: 'sample', tempOffsetC: 3 }) });
		const stored = { hours: temps(), fetch: fetches(), runs: runs() };
		expect(stored.runs.at(-1)).toMatchObject({ status: 'ok', scheduledSlot: bkk('11:00:00') });

		await expect(suspended).rejects.toThrow('outlived its lease');
		expect({ hours: temps(), fetch: fetches(), runs: runs() }).toEqual(stored);
		expect(requests).toHaveLength(4);
	});
});

describe('a refused token', () => {
	it.each([
		['at the range check', 1, 'failed', 0],
		['at the first Point', 2, 'failed', 0],
		['between the two requests of the third Point', 7, 'partial', 2]
	])('%s stops the job at once, and it exits 1', async (_, nth, status, stored) => {
		let asked = 0;
		const { failed, requests, attempts } = await fetchAt(bkk('10:00:00'), {
			respond: () =>
				++asked >= nth ? { kind: 'error', status: 401, message: 'Unauthenticated.' } : sample
		});
		expect(failed).toBe(true);
		expect(requests).toHaveLength(nth);
		expect(attempts).toEqual([expect.objectContaining({ status, stoppedBy: 'unauthorized' })]);
		expect([...fetches().keys()].sort()).toEqual(
			[first, second]
				.slice(0, stored)
				.map((p) => p.dist_code)
				.sort()
		);
		expect(temps(third).size).toBe(0);
		expect(runs()).toEqual([
			expect.objectContaining({
				status,
				fetchedPoints: stored,
				error: expect.stringMatching(/^stopped by unauthorized; .*HTTP 401: the token is wrong/)
			})
		]);
	});

	it('in a retry keeps the Points of both attempts, records why and makes no third', async () => {
		const failing = [first, third];
		let retried = 0;
		const { failed, requests, attempts } = await fetchAt(bkk('10:00:00'), {
			respond: (request) => {
				if (request.receivedAt < bkk('10:05:00')) {
					return failing.some((point) => isFor(request, point)) ? error500 : sample;
				}
				return ++retried > 3 ? { kind: 'error', status: 401, message: 'no' } : sample;
			}
		});
		expect(failed).toBe(true);
		expect(attempts).toEqual([
			expect.objectContaining({ attempt: 1, status: 'partial', fetchedPoints: 75 }),
			expect.objectContaining({ attempt: 2, fetchedPoints: 1, stoppedBy: 'unauthorized' })
		]);
		expect(requests.filter((r) => r.receivedAt >= bkk('10:05:00'))).toHaveLength(1 + 2 + 1);
		expect(fetches().size).toBe(76);
		expect(temps(second).size).toBe(16 + 24 + 24);
		expect(failing.map((point) => temps(point).size).sort()).toEqual([0, 16 + 24 + 24]);
		expect(runs()).toHaveLength(2);
		expect(runs()[1]).toMatchObject({ status: 'partial', slotPoints: 76 });
		expect(runs()[1].error).toMatch(/^stopped by unauthorized; .*HTTP 401/);
	});

	it('leaves the other attempts to a manual run with a new token', async () => {
		await fetchAt(bkk('10:00:00'), { token: 'expired' });
		const { failed } = await fetchAt(bkk('10:20:00'));
		expect(failed).toBe(false);
		expect(runs().map((run) => [run.attempt, run.status])).toEqual([
			[1, 'failed'],
			[2, 'ok']
		]);
	});
});

describe('HTTP 429', () => {
	it.each([
		['7', 7 * SECOND],
		[undefined, MINUTE],
		['Wed, 16 Dec 2026 03:30:00 GMT', MINUTE]
	])('with Retry-After %s waits %i ms, then asks the same again', async (retryAfter, ms) => {
		const { requests } = await fetchAt(bkk('10:00:00'), {
			respond: (request, nth) =>
				isFor(request, second) && nth === 1 ? { kind: 'rate-limited', retryAfter } : sample
		});
		const [limited, again] = requests.filter((request) => isFor(request, second));
		expect(again).toEqual({ ...limited, receivedAt: after(limited.receivedAt, ms) });
		expect(runs()).toEqual([expect.objectContaining({ status: 'ok' })]);
	});

	it('that lasts stops the attempt after five waits, keeps its Points and leaves the rest', async () => {
		const { requests, failed } = await fetchAt(bkk('10:00:00'), {
			respond: (request) =>
				request.endpoint === 'range' ||
				isFor(request, first) ||
				request.receivedAt >= bkk('10:08:00')
					? sample
					: { kind: 'rate-limited' }
		});
		expect(failed).toBe(false);
		const [one, two] = runs();
		expect(requests.filter((r) => r.receivedAt < two.startedAt)).toHaveLength(1 + 2 + 1 + 5);
		expect(one).toMatchObject({ status: 'partial', fetchedPoints: 1 });
		expect(one.error).toMatch(/^stopped by rate-limit; point \d+: HTTP 429/);
		expect(two).toMatchObject({ status: 'ok', fetchedPoints: 76 });
	});

	it.each([
		['599', 2],
		['600', 1]
	])(
		'at the start with Retry-After %s: waits only when it can still ask before minute 10',
		async (retryAfter, count) => {
			const { requests } = await fetchAt(bkk('10:44:00'), {
				respond: (_, nth) => (nth === 1 ? { kind: 'rate-limited', retryAfter } : error500)
			});
			expect(requests).toHaveLength(count);
			expect(runs()[0].finishedAt).toEqual(bkk(count === 2 ? '10:53:59' : '10:44:00'));
		}
	);
});

describe('the store', () => {
	it.each(['point_hour', 'point_fetch', 'hourly_fetch_run'])(
		'holds neither values nor a result when the write of %s fails',
		async (table) => {
			await fetchAt(bkk('10:00:00'));
			const before = { hours: temps(), fetch: fetches() };
			const event = table === 'hourly_fetch_run' ? 'UPDATE' : 'INSERT';
			db.$client.exec(
				`CREATE TRIGGER crash BEFORE ${event} ON ${table} WHEN (SELECT count(*) FROM hourly_fetch_run) = 2 BEGIN SELECT RAISE(ABORT, 'crash'); END`
			);
			const fetch = fetchAt(bkk('11:00:00'), {
				respond: () => ({ kind: 'sample', tempOffsetC: 5 })
			});
			await expect(fetch).rejects.toThrow('crash');
			expect({ hours: temps(), fetch: fetches() }).toEqual(before);
			expect(runs().at(-1)).toMatchObject({ status: null, finishedAt: null });
		}
	);

	it('is free for the web process to write while an attempt asks', async () => {
		const locked: boolean[] = [];
		await fetchAt(bkk('10:00:00'), {
			respond: () => {
				locked.push(db.$client.inTransaction);
				return sample;
			}
		});
		expect(locked).toEqual(Array.from({ length: 155 }, () => false));
	});
});

/** The most arrivals in any 60 seconds. */
const busiestMinute = (times: number[]) =>
	Math.max(...times.map((t) => times.filter((u) => u >= t && u < t + MINUTE).length));

describe('the time an attempt takes', () => {
	const LAST_END = bkk('11:00:00').getTime() - 61 * SECOND;
	/** The timeout the client set on its last request. The test waits 20 ms instead. */
	let timeoutMs = 0;

	beforeEach(() => {
		const timeout = AbortSignal.timeout.bind(AbortSignal);
		vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
			timeoutMs = ms;
			return timeout(20);
		});
	});

	// Each pattern moves the clock as a slow TMD would: by `ms` for an answer, by the client's own
	// timeout for a hang.
	const hang = () => ({ ms: timeoutMs, answer: { kind: 'hang' } as const });
	const patterns: Record<string, (nth: number) => { ms: number; answer: FakeTmdAnswer }> = {
		'every request takes 1 ms less than the timeout': () => ({ ms: timeoutMs - 1, answer: sample }),
		'every request hangs': hang,
		'a 429 wait ends 1 ms before the deadline and the request hangs': (nth) =>
			nth === 1 ? { ms: 999, answer: { kind: 'rate-limited', retryAfter: '599' } } : hang(),
		'the rate limit would hold a request past the deadline': (nth) =>
			nth === 1
				? { ms: 0, answer: { kind: 'rate-limited', retryAfter: '570' } }
				: { ms: 0, answer: sample },
		'each request takes 3.8 s': () => ({ ms: 3800, answer: sample })
	};
	const slowest: number[] = [];

	it.each(Object.keys(patterns))(
		'leaves 61 s before the next slot, a wait for the write lock included, when it starts at minute 48 and %s',
		async (name) => {
			const start = bkk('10:48:00');
			const clock = steppedClock(start);
			const sentAt: number[] = [];
			const job = await newProcess({
				clock,
				respond: () => {
					sentAt.push(clock.now().getTime());
					const { ms, answer } = patterns[name](sentAt.length);
					void clock.sleep(ms);
					return answer;
				}
			});
			expect((await job.start()).attempts).toHaveLength(1);
			expect(Math.max(...sentAt)).toBeLessThan(bkk('10:58:00').getTime());
			const lockWait = db.$client.pragma('busy_timeout', { simple: true }) as number;
			const stored = after(clock.now(), lockWait);
			expect(stored.getTime()).toBeLessThanOrEqual(LAST_END);
			expect(holdsLease(start, stored)).toBe(true);
			slowest.push(clock.now().getTime());
		}
	);

	it('is the deadline and one whole request timeout in the slowest of these', () => {
		expect(Math.max(...slowest)).toBe(bkk('10:58:00').getTime() - 1 + REQUEST_TIMEOUT_MS);
	});

	it('keeps TMD at 60 requests in any minute over a job with retries and the next job', async () => {
		const clock = steppedClock(bkk('10:00:00'));
		const arrivals: number[] = [];
		const respond: RespondTmd = (_, nth) => {
			void clock.sleep((arrivals.length * 7919) % 900);
			arrivals.push(clock.now().getTime());
			void clock.sleep((arrivals.length * 104_729) % 700);
			return arrivals.length % 3 === 0 && nth < 3 ? error500 : sample;
		};
		for (const slot of ['10:00:00', '11:00:00']) {
			await clock.sleep(bkk(slot).getTime() - clock.now().getTime());
			await (await newProcess({ clock, respond })).start();
		}
		expect(runs().length).toBeGreaterThan(3);
		expect(arrivals.length).toBeGreaterThan(390);
		expect(busiestMinute(arrivals)).toBe(60);
	});
});
