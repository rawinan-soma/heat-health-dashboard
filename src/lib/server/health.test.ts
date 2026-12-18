import { describe, expect, it } from 'vitest';
import { GET as healthRoute } from '../../routes/health/+server.ts';
import { points } from '../reference/index.ts';
import { openDb } from './db/client.ts';
import { healthOf } from './health.ts';
import { finishRun } from './testing/finish-run.ts';
import { tempDbPath } from './testing/temp-db.ts';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-13T12:00:00Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR);
const well = { dataTime: hoursAgo(2), missingProvinces: 1, fetchFailedBanner: false };

describe('healthOf', () => {
	it('answers 200 with the Data Time and the Provinces without data when all is well', () => {
		expect(healthOf(well, now)).toEqual({
			httpStatus: 200,
			body: {
				status: 'ok',
				problems: [],
				dataTime: '2026-12-13T10:00:00.000Z',
				missingProvinces: 1
			}
		});
	});

	it('still answers 200 at exactly 3 hours and exactly 10 Provinces without data', () => {
		const health = healthOf({ ...well, dataTime: hoursAgo(3), missingProvinces: 10 }, now);
		expect(health.httpStatus).toBe(200);
	});

	it('answers 503 when the Data Time is over 3 hours old', () => {
		const dataTime = new Date(hoursAgo(3).getTime() - 1);
		expect(healthOf({ ...well, dataTime }, now)).toMatchObject({
			httpStatus: 503,
			body: { status: 'unavailable', problems: ['stale'] }
		});
	});

	it('answers 503 when Points are unexpired and no slot ever had 67 Points', () => {
		expect(healthOf({ ...well, dataTime: null }, now)).toMatchObject({
			httpStatus: 503,
			body: { problems: ['no-data-time'], dataTime: null }
		});
	});

	it('answers 503 when more than 10 Provinces have no data', () => {
		expect(healthOf({ ...well, missingProvinces: 11 }, now)).toMatchObject({
			httpStatus: 503,
			body: { problems: ['missing-provinces'], missingProvinces: 11 }
		});
	});

	it('names both problems when the data is old and incomplete', () => {
		const health = healthOf({ ...well, dataTime: hoursAgo(4), missingProvinces: 30 }, now);
		expect(health.body.problems).toEqual(['stale', 'missing-provinces']);
	});

	it('names every cause, with the Data Time, when every Point has expired', () => {
		const dashboard = { dataTime: hoursAgo(25), missingProvinces: 77, fetchFailedBanner: true };
		expect(healthOf(dashboard, now)).toEqual({
			httpStatus: 503,
			body: {
				status: 'unavailable',
				problems: ['no-forecast', 'stale', 'missing-provinces'],
				dataTime: '2026-12-12T11:00:00.000Z',
				missingProvinces: 77
			}
		});
	});
});

describe('GET /health', () => {
	// 06:00 Asia/Bangkok on 2026-12-13.
	const slot = new Date('2026-12-12T23:00:00Z');
	const MIDDAY = [10, 11, 12, 13, 14, 15, 16, 17, 18];
	const all = points.map((point) => point.dist_code);

	type Run = { slot: Date; pointIds: string[]; withoutValue?: string[] };

	const at = (ms: number) => new Date(slot.getTime() + ms);

	/** The route's answer at `now` over a database in which `runs` finished, 3 minutes after their slots. */
	async function answer(runs: Run[], now: Date) {
		const db = openDb(tempDbPath());
		for (const { slot, pointIds, withoutValue = [] } of runs) {
			finishRun(db, {
				slot,
				fetchedAt: new Date(slot.getTime() + 3 * 60_000),
				pointIds,
				hours: pointIds
					.filter((pointId) => !withoutValue.includes(pointId))
					.flatMap((pointId) =>
						MIDDAY.map((hour) => ({ pointId, day: '2026-12-13', hour, tempC: 34, humidity: 60 }))
					)
			});
		}
		const locals = { db, now: () => now, forecastDays: 2, imageDir: null, siteUrl: null };
		const response = await healthRoute({ locals } as Parameters<typeof healthRoute>[0]);
		const { problems } = await response.json();
		return { status: response.status, problems };
	}

	it('answers 200 when the Data Time is exactly 3 hours old, and 503 as stale 1 ms later', async () => {
		const runs = [{ slot, pointIds: all }];
		expect(await answer(runs, at(3 * HOUR))).toEqual({ status: 200, problems: [] });
		expect(await answer(runs, at(3 * HOUR + 1))).toEqual({ status: 503, problems: ['stale'] });
	});

	it('counts the 3 hours from the last slot with 67 Points, not from a later one with 66', async () => {
		const runs = [
			{ slot, pointIds: all },
			{ slot: at(HOUR), pointIds: all.slice(0, 66) }
		];
		expect(await answer(runs, at(3 * HOUR))).toEqual({ status: 200, problems: [] });
		expect(await answer(runs, at(3 * HOUR + 1))).toEqual({ status: 503, problems: ['stale'] });
	});

	it('names no-data-time alone when two slots of 66 Points gave every Province a value', async () => {
		const runs = [
			{ slot, pointIds: all.slice(0, 66) },
			{ slot: at(HOUR), pointIds: all.slice(-66) }
		];
		expect(await answer(runs, at(2 * HOUR))).toEqual({ status: 503, problems: ['no-data-time'] });
	});

	it('names missing-provinces alone when a whole fetch left 11 Provinces without a value', async () => {
		const runs = [{ slot, pointIds: all, withoutValue: all.slice(0, 11) }];
		expect(await answer(runs, at(HOUR))).toEqual({ status: 503, problems: ['missing-provinces'] });
	});

	it('names every cause that holds on a first deploy', async () => {
		expect(await answer([], slot)).toEqual({
			status: 503,
			problems: ['no-forecast', 'no-data-time', 'missing-provinces']
		});
	});

	it('names every cause that holds once every Point has expired', async () => {
		expect(await answer([{ slot, pointIds: all }], at(25 * HOUR))).toEqual({
			status: 503,
			problems: ['no-forecast', 'stale', 'missing-provinces']
		});
	});
});
