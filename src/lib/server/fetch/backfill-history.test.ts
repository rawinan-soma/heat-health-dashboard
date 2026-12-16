import { afterEach, describe, expect, it } from 'vitest';
import { loadDashboard } from '../dashboard.ts';
import { openDb } from '../db/client.ts';
import { fetchRun } from '../db/schema.ts';
import {
	FAKE_WEATHERAPI_KEY,
	QUOTA_EXCEEDED,
	startFakeWeatherApi,
	type FakeWeatherApi,
	type Respond
} from '../testing/fake-weatherapi.ts';
import { runNode } from '../testing/spawn.ts';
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
	it('fills every trend day on a page that was already cached, and records no Fetch Run', async () => {
		const path = tempDbPath();
		const db = openDb(path);
		const trend = () => loadDashboard(db, () => now, 2).trend;
		expect(trend().map((day) => day.reading)).toEqual([null, null, null, null, null]);

		const result = await backfill(path);

		expect(result.stderr).toBe('');
		expect(result.status).toBe(0);
		expect(result.requests).toHaveLength(5 * 126);
		expect(trend().map((day) => day.date)).toEqual(DAYS);
		expect(trend().every((day) => day.reading !== null)).toBe(true);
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
		expect(first.stdout).toContain('backfill: 2026-12-12: 126 of 126 points complete');
		expect(first.stdout).toContain('backfill: 2026-12-11: 0 of 126 points complete');

		const second = await backfill(path);
		expect(second.status).toBe(0);
		expect(new Set(second.requests.map((r) => r.date))).toEqual(
			new Set(['2026-12-10', '2026-12-11'])
		);
		expect(second.requests).toHaveLength(2 * 126);

		expect((await backfill(path)).requests).toHaveLength(0);
	});

	it('stops at the first quota answer and exits 1', async () => {
		const result = await backfill(tempDbPath(), () => QUOTA_EXCEEDED);
		expect(result.status).toBe(1);
		expect(result.requests).toHaveLength(1);
		expect(result.stdout).not.toContain(FAKE_WEATHERAPI_KEY);
	});
});
