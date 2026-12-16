import { afterEach, describe, expect, it } from 'vitest';
import { openDb } from '../db/client.ts';
import { points } from '../../reference/index.ts';
import { fetchRun, historyHour } from '../db/schema.ts';
import {
	FAKE_WEATHERAPI_KEY,
	QUOTA_EXCEEDED,
	startFakeWeatherApi,
	type FakeWeatherApi,
	type Respond
} from '../testing/fake-weatherapi.ts';
import { runNode } from '../testing/spawn.ts';
import { OLD_KHET } from '../testing/old-khet.ts';
import { tempDbPath } from '../testing/temp-db.ts';

const now = new Date('2026-12-15T02:30:00Z');
const DAYS = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'];
let fake: FakeWeatherApi | undefined;
afterEach(() => fake?.close());

async function backfill(databasePath: string, respond?: Respond) {
	await fake?.close();
	fake = await startFakeWeatherApi({ now: () => now, respond });
	const result = await runNode(['src/lib/server/fetch/backfill-history.ts'], {
		DATABASE_PATH: databasePath,
		WEATHERAPI_KEY: FAKE_WEATHERAPI_KEY,
		WEATHERAPI_BASE_URL: fake.baseUrl,
		FIXED_NOW: now.toISOString()
	});
	return { ...result, requests: fake.requests };
}

describe('history backfill entry', () => {
	it('stores every hour of the five days before today, and records no Fetch Run', async () => {
		const path = tempDbPath();
		const result = await backfill(path);

		expect(result.stderr).toBe('');
		expect(result.status).toBe(0);
		expect(result.requests).toHaveLength(5 * 77);
		const db = openDb(path);
		const stored = Map.groupBy(db.select().from(historyHour).all(), (row) => row.dateBkk);
		expect([...stored].map(([date, rows]) => [date, rows.length]).sort()).toEqual(
			DAYS.map((date) => [date, 77 * 24])
		);
		expect(db.select().from(fetchRun).all()).toEqual([]);
	});

	it('run again, asks only for what failed or came back short', async () => {
		const path = tempDbPath();
		const first = await backfill(path, (_at, _nth, endpoint) => {
			const date = endpoint.name === 'history' ? endpoint.date : '';
			if (date === '2026-12-11') return { kind: 'short' };
			if (date === '2026-12-10') return { kind: 'error', status: 500, code: 9999, message: 'x' };
			return { kind: 'sample' };
		});
		expect(first.status).toBe(1);
		expect(first.stdout).toContain('backfill: 2026-12-12: 77 of 77 points complete');
		expect(first.stdout).toContain('backfill: 2026-12-11: 0 of 77 points complete');

		const second = await backfill(path);
		expect(second.status).toBe(0);
		expect(new Set(second.requests.map((r) => r.date))).toEqual(
			new Set(['2026-12-10', '2026-12-11'])
		);
		expect(second.requests).toHaveLength(2 * 77);

		expect((await backfill(path)).requests).toHaveLength(0);
	});

	it('counts current Points only, though history of other Bangkok khet remains', async () => {
		const path = tempDbPath();
		const day = DAYS[4];
		openDb(path)
			.insert(historyHour)
			.values(
				Array.from({ length: 24 }, (_, hour) => ({
					pointId: OLD_KHET,
					timeEpoch: Date.parse(`${day}T00:00:00+07:00`) / 1000 + hour * 3600,
					dateBkk: day,
					fetchedAt: now,
					tempC: 37,
					humidity: 79,
					heatindexC: 0
				}))
			)
			.run();
		const result = await backfill(path, (at) =>
			at.lat === points[0].lat && at.lon === points[0].lon
				? { kind: 'error', status: 500, code: 9999, message: 'x' }
				: { kind: 'sample' }
		);
		expect(result.stdout).toContain(`backfill: ${day}: 76 of 77 points complete`);
		expect(result.status).toBe(1);
	});

	it('stops at the first quota answer and exits 1', async () => {
		const result = await backfill(tempDbPath(), () => QUOTA_EXCEEDED);
		expect(result.status).toBe(1);
		expect(result.requests).toHaveLength(1);
		expect(result.stdout).not.toContain(FAKE_WEATHERAPI_KEY);
	});
});
