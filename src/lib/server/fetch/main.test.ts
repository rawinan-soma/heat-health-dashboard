import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { FAKE_WEATHERAPI_KEY } from '../testing/fake-weatherapi.ts';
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

describe('fetch entry', () => {
	it('migrates an empty database and stores a forecast for every Point', async () => {
		const path = tempDbPath();
		const result = await runFetchEntry({ databasePath: path });
		expect(result.status).toBe(0);
		expect(result.stderr).toBe('');
		expect(result.requests).toBe(126);
		expect(result.stdout).toMatch(/^fetch: run 1 attempt 1 ok, 126 points\n$/);
		expect(appTablesIn(path)).toEqual(APP_TABLES);
		expect(fetchRuns(path)).toEqual([{ attempt: 1, status: 'ok', forecast_points: 126 }]);
	});

	it('exits with an error when no Point answers, and never prints the key', async () => {
		const path = tempDbPath();
		const result = await runFetchEntry({
			databasePath: path,
			respond: () => ({ kind: 'error', status: 403, code: 2007, message: 'quota exceeded' })
		});
		expect(result.status).toBe(1);
		expect(result.stdout).toContain('fetch: run 1 attempt 1 failed, 0 points');
		expect(result.stdout + result.stderr).not.toContain(FAKE_WEATHERAPI_KEY);
		expect(fetchRuns(path)).toEqual([{ attempt: 1, status: 'failed', forecast_points: 0 }]);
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
