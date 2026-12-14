import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { points } from '../../reference/index.ts';
import { FAKE_WEATHERAPI_KEY, QUOTA_EXCEEDED } from '../testing/fake-weatherapi.ts';
import { runFetchEntry } from '../testing/fetch-entry.ts';
import { runNode } from '../testing/spawn.ts';
import { APP_TABLES, appTablesIn } from '../testing/tables.ts';
import { tempDbPath } from '../testing/temp-db.ts';

const fetchRuns = (path: string) => {
	const sqlite = new Database(path, { readonly: true });
	try {
		return sqlite.prepare('SELECT attempt, status, forecast_points FROM fetch_run').all();
	} finally {
		sqlite.close();
	}
};

const NARATHIWAT = points.find((p) => p.dist_code === '9601')!;
// A stopped clock one minute after the 06:00 Asia/Bangkok slot, so the request pacing and the
// retries within the hour take no real time.
const now = new Date('2026-12-12T23:01:00Z');

describe('fetch entry', () => {
	it('migrates an empty database and stores a forecast for every Point', async () => {
		const path = tempDbPath();
		const result = await runFetchEntry({ databasePath: path, now });
		expect(result.status).toBe(0);
		expect(result.stderr).toBe('');
		expect(result.requests).toBe(126 + 126);
		expect(result.stdout).toMatch(
			/^fetch: run 1 attempt 1 ok, 126 points, history of 126 points\n$/
		);
		expect(appTablesIn(path)).toEqual(APP_TABLES);
		expect(fetchRuns(path)).toEqual([{ attempt: 1, status: 'ok', forecast_points: 126 }]);
	});

	it('exits with an error when no Point answers, and never prints the key', async () => {
		const path = tempDbPath();
		const result = await runFetchEntry({ databasePath: path, now, respond: () => QUOTA_EXCEEDED });
		expect(result.status).toBe(1);
		expect(result.stdout).toContain('fetch: run 1 attempt 1 failed, 0 points, history of 0 points');
		expect(result.stdout + result.stderr).not.toContain(FAKE_WEATHERAPI_KEY);
		expect(fetchRuns(path)).toEqual([{ attempt: 1, status: 'failed', forecast_points: 0 }]);
	});

	it('prints each attempt and exits 0 when retries leave a partial set', async () => {
		const path = tempDbPath();
		const result = await runFetchEntry({
			databasePath: path,
			now,
			respond: (at) =>
				at.lat === NARATHIWAT.lat && at.lon === NARATHIWAT.lon
					? { kind: 'error', status: 500, code: 0, message: 'boom' }
					: { kind: 'sample' }
		});
		expect(result.status).toBe(0);
		// Narathiwat fails both its forecast and its history, so each retry asks it for both.
		expect(result.requests).toBe(2 * (126 + 3));
		expect(result.stdout.split('\n').filter((line) => line.startsWith('fetch: run'))).toEqual([
			'fetch: run 1 attempt 1 partial, 125 points, history of 125 points',
			'fetch: run 2 attempt 2 partial, 125 points, history of 0 points',
			'fetch: run 3 attempt 3 partial, 125 points, history of 0 points',
			'fetch: run 4 attempt 4 partial, 125 points, history of 0 points'
		]);
	});

	it('calls nothing and exits 0 when the slot has no attempt left', async () => {
		const path = tempDbPath();
		const result = await runFetchEntry({
			databasePath: path,
			now: new Date('2026-12-13T00:30:00Z')
		});
		expect(result.status).toBe(0);
		expect(result.requests).toBe(0);
		expect(result.stdout).toBe(
			'fetch: no attempt left for the slot 2026-12-12T23:00:00.000Z at 2026-12-13T00:30:00.000Z: outside the hour after the slot\n'
		);
		expect(fetchRuns(path)).toEqual([]);
	});

	it('fails without WEATHERAPI_KEY', async () => {
		const result = await runNode(['src/lib/server/fetch/main.ts'], { DATABASE_PATH: tempDbPath() });
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain('WEATHERAPI_KEY is not set');
	});

	it('fails without DATABASE_PATH', async () => {
		const result = await runNode(['src/lib/server/fetch/main.ts'], { WEATHERAPI_KEY: 'x' });
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain('DATABASE_PATH is not set');
	});
});
