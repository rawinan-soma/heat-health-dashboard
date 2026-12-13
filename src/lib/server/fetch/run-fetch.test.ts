import { asc, count } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { points } from '../../reference/index.ts';
import { openDb, type Db } from '../db/client.ts';
import { fetchRun, forecastHour } from '../db/schema.ts';
import {
	FAKE_WEATHERAPI_KEY,
	startFakeWeatherApi,
	type FakeForecast
} from '../testing/fake-weatherapi.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { runFetch } from './run-fetch.ts';
import { createWeatherApi } from './weatherapi.ts';

// 18:00 Asia/Bangkok on 2026-12-13, which is 11:00 UTC.
const slot = new Date('2026-12-13T11:00:00Z');
const now = () => new Date('2026-12-13T11:02:00Z');
const PHITSANULOK = points.find((p) => p.dist_code === '6501')!;
const SAMPLE_HOURS_PER_DAY = 13;

let closeFake: (() => Promise<void>) | undefined;
afterEach(async () => {
	await closeFake?.();
	vi.restoreAllMocks();
});

async function fetchOnce(db: Db, respond?: (at: { lat: number; lon: number }) => FakeForecast) {
	const fake = await startFakeWeatherApi({ now, respond });
	closeFake = fake.close;
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const result = await runFetch({
		db,
		weatherApi: createWeatherApi({ key: FAKE_WEATHERAPI_KEY, baseUrl: fake.baseUrl }),
		now,
		slot,
		forecastDays: 2
	});
	return { result, fake, logs: log.mock.calls.map((args) => args.join(' ')) };
}

const isPoint = (point: { lat: number; lon: number }) => (at: { lat: number; lon: number }) =>
	at.lat === point.lat && at.lon === point.lon;

describe('runFetch', () => {
	it('stores today and two forecast days for all 126 Points and records an ok Fetch Run', async () => {
		const db = openDb(tempDbPath());
		const { result, fake } = await fetchOnce(db);

		expect(fake.requests).toHaveLength(126);
		expect(fake.requests.every((r) => r.days === 3 && r.keyAccepted)).toBe(true);
		expect(result).toEqual({ id: 1, attempt: 1, status: 'ok', forecastPoints: 126 });
		expect(db.select().from(fetchRun).all()).toEqual([
			{
				id: 1,
				scheduledSlot: slot,
				attempt: 1,
				startedAt: now(),
				finishedAt: now(),
				status: 'ok',
				forecastPoints: 126,
				historyPoints: 0,
				error: null
			}
		]);
		const [{ rows }] = db.select({ rows: count() }).from(forecastHour).all();
		expect(rows).toBe(126 * 3 * SAMPLE_HOURS_PER_DAY);
	});

	it('stores each hour with its Asia/Bangkok date and the raw provider values', async () => {
		const db = openDb(tempDbPath());
		await fetchOnce(db);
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
			fetchedAt: now(),
			scheduledSlot: slot,
			tempC: 24.5,
			humidity: 89,
			heatindexC: 26.9
		});
	});

	it('stores the Points that answer when others fail, and logs each failure without the key', async () => {
		const db = openDb(tempDbPath());
		const failing = points.slice(0, 3);
		const { result, logs } = await fetchOnce(db, (at) => {
			if (isPoint(failing[0])(at)) return { kind: 'error', status: 500, code: 0, message: 'boom' };
			if (isPoint(failing[1])(at)) return { kind: 'malformed' };
			if (isPoint(failing[2])(at))
				return {
					kind: 'error',
					status: 400,
					code: 1006,
					message: 'No location found matching parameter q'
				};
			return { kind: 'sample' };
		});

		expect(result.status).toBe('partial');
		expect(result.forecastPoints).toBe(123);
		const stored = new Set(
			db
				.selectDistinct({ pointId: forecastHour.pointId })
				.from(forecastHour)
				.all()
				.map((r) => r.pointId)
		);
		expect(stored.size).toBe(123);
		for (const point of failing) expect(stored.has(point.dist_code)).toBe(false);
		expect(logs).toEqual([
			`fetch: point ${failing[0].dist_code}: HTTP 500 code 0: boom`,
			`fetch: point ${failing[1].dist_code}: malformed response: no forecast days`,
			`fetch: point ${failing[2].dist_code}: HTTP 400 code 1006: No location found matching parameter q`
		]);
		const [run] = db.select().from(fetchRun).all();
		expect(run.error).toBe(
			`3 points failed; first: point ${failing[0].dist_code}: HTTP 500 code 0: boom`
		);
	});

	it('records a failed Fetch Run when no Point answers', async () => {
		const db = openDb(tempDbPath());
		const { result, logs } = await fetchOnce(db, () => ({
			kind: 'error',
			status: 403,
			code: 2007,
			message: 'API key has exceeded calls per month quota.'
		}));
		expect(result.status).toBe('failed');
		expect(result.forecastPoints).toBe(0);
		expect(db.select({ rows: count() }).from(forecastHour).all()).toEqual([{ rows: 0 }]);
		expect(logs.join('\n')).not.toContain(FAKE_WEATHERAPI_KEY);
	});

	it('counts a second run in the same slot as the next attempt and replaces its hours', async () => {
		const db = openDb(tempDbPath());
		await fetchOnce(db);
		await closeFake?.();
		const { result } = await fetchOnce(db, (at) =>
			isPoint(PHITSANULOK)(at) ? { kind: 'sample', tempOffsetC: 1 } : { kind: 'sample' }
		);
		expect(result).toMatchObject({ id: 2, attempt: 2, status: 'ok' });
		const [{ rows }] = db.select({ rows: count() }).from(forecastHour).all();
		expect(rows).toBe(126 * 3 * SAMPLE_HOURS_PER_DAY);
	});
});
