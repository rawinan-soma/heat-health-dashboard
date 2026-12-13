import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { tempDbPath } from '../testing/temp-db.ts';

function runFetch(env: Record<string, string>) {
	return spawnSync(process.execPath, ['src/lib/server/fetch/main.ts'], {
		env: { PATH: process.env.PATH, ...env },
		encoding: 'utf8'
	});
}

describe('fetch entry', () => {
	it('migrates an empty database and exits', () => {
		const path = tempDbPath();
		const result = runFetch({ DATABASE_PATH: path });
		expect(result.stderr).toBe('');
		expect(result.status).toBe(0);
		const sqlite = new Database(path, { readonly: true });
		const tables = sqlite
			.prepare(
				"select name from sqlite_master where type = 'table' and name in ('forecast_hour', 'history_hour', 'fetch_run')"
			)
			.pluck()
			.all();
		sqlite.close();
		expect(tables).toHaveLength(3);
	});

	it('fails without DATABASE_PATH', () => {
		const result = runFetch({});
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain('DATABASE_PATH is not set');
	});
});
