import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { runNode } from '../testing/spawn.ts';
import { APP_TABLES, appTablesIn } from '../testing/tables.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { databasePath, openDb } from './client.ts';
import { fetchRun } from './schema.ts';

const OPEN_DB = "import { openDb } from './src/lib/server/db/client.ts'; openDb(process.argv[1]);";

describe('openDb', () => {
	it('creates the three tables on an empty database', () => {
		const path = tempDbPath();
		openDb(path).$client.close();
		expect(appTablesIn(path)).toEqual(APP_TABLES);
	});

	it('opens an already migrated database without changing it', () => {
		const path = tempDbPath();
		openDb(path).$client.close();
		openDb(path).$client.close();
		expect(appTablesIn(path)).toEqual(APP_TABLES);
	});

	// Reproduces the web server and a fetch job starting together on a new file: both processes see
	// no applied migration while another connection holds the write lock.
	it('migrates once when two processes open a new database together', async () => {
		const path = tempDbPath();
		const holder = new Database(path);
		holder.pragma('journal_mode = WAL');
		holder.exec(
			'CREATE TABLE "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)'
		);
		holder.exec('BEGIN IMMEDIATE');
		const opening = [1, 2].map(() => runNode(['--input-type=module', '-e', OPEN_DB, path]));
		await new Promise((resolve) => setTimeout(resolve, 1500));
		holder.exec('ROLLBACK');
		holder.close();

		const results = await Promise.all(opening);
		expect(results).toEqual([
			{ status: 0, stdout: '', stderr: '' },
			{ status: 0, stdout: '', stderr: '' }
		]);
		expect(appTablesIn(path)).toEqual(APP_TABLES);
	});

	it('lets a writer commit while a reader has a read open, and the reader keeps its snapshot', () => {
		const path = tempDbPath();
		const reader = openDb(path).$client;
		const writer = openDb(path);
		reader.exec('BEGIN');
		const countRuns = () => reader.prepare('SELECT count(*) FROM fetch_run').pluck().get();
		expect(countRuns()).toBe(0);

		writer
			.insert(fetchRun)
			.values({ scheduledSlot: new Date(), attempt: 1, startedAt: new Date() })
			.run();

		expect(countRuns()).toBe(0);
		reader.exec('COMMIT');
		expect(countRuns()).toBe(1);
	});

	it('refuses a fetch run status outside ok, partial and failed', () => {
		const db = openDb(tempDbPath());
		const insert = (status: string) =>
			db.$client
				.prepare(
					'INSERT INTO fetch_run (scheduled_slot, attempt, started_at, status) VALUES (0, 1, 0, ?)'
				)
				.run(status);
		expect(() => insert('ok')).not.toThrow();
		expect(() => insert('done')).toThrow(/CHECK constraint failed/);
	});
});

describe('databasePath', () => {
	it('refuses to start without DATABASE_PATH', () => {
		expect(() => databasePath({})).toThrow('DATABASE_PATH is not set');
	});
});
