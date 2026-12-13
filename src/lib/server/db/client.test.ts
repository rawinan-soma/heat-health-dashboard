import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { tempDbPath } from '../testing/temp-db.ts';
import { databasePath, openDb } from './client.ts';

function tableNames(path: string): string[] {
	const sqlite = new Database(path, { readonly: true });
	try {
		return sqlite
			.prepare(
				"select name from sqlite_master where type = 'table' and name not like '\\_\\_%' escape '\\' and name != 'sqlite_sequence' order by name"
			)
			.pluck()
			.all() as string[];
	} finally {
		sqlite.close();
	}
}

describe('openDb', () => {
	it('creates the three tables on an empty database', () => {
		const path = tempDbPath();
		openDb(path).$client.close();
		expect(tableNames(path)).toEqual(['fetch_run', 'forecast_hour', 'history_hour']);
	});

	it('opens an already migrated database without changing it', () => {
		const path = tempDbPath();
		openDb(path).$client.close();
		openDb(path).$client.close();
		expect(tableNames(path)).toEqual(['fetch_run', 'forecast_hour', 'history_hour']);
	});

	it('uses WAL and waits for a busy writer', () => {
		const sqlite = openDb(tempDbPath()).$client;
		expect(sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
		expect(sqlite.pragma('busy_timeout', { simple: true })).toBeGreaterThan(0);
		sqlite.close();
	});
});

describe('databasePath', () => {
	it('refuses to start without DATABASE_PATH', () => {
		expect(() => databasePath({})).toThrow('DATABASE_PATH is not set');
	});
});
