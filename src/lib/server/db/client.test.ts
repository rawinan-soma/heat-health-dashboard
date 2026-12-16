import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { describe, expect, it } from 'vitest';
import { runNode } from '../testing/spawn.ts';
import { APP_TABLES, appTablesIn } from '../testing/tables.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { databasePath, openDb } from './client.ts';
import { fetchRun } from './schema.ts';

const OPEN_DB = "import { openDb } from './src/lib/server/db/client.ts'; openDb(process.argv[1]);";

describe('openDb', () => {
	it('creates every table on an empty database', () => {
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

	it('adds the tables of hourly forecasts and keeps every old row and table as it was', () => {
		const path = tempDbPath();
		const old = new Database(path);
		old.exec(
			'CREATE TABLE "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)'
		);
		for (const migration of readMigrationFiles({ migrationsFolder: 'drizzle' }).slice(0, 2)) {
			for (const statement of migration.sql) old.exec(statement);
			old
				.prepare('INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES (?, ?)')
				.run(migration.hash, migration.folderMillis);
		}
		old.exec(`
			INSERT INTO fetch_run VALUES (7, 100, 1, 101, 102, 'partial', 76, 75, 'boom', 70), (8, 100, 2, 103, NULL, NULL, 0, 0, NULL, 0);
			INSERT INTO forecast_hour VALUES ('1101', 3600, '1970-01-01', 101, 100, 33.5, 60.25, 41), ('1017', 3600, '1970-01-01', 101, 100, 34, 61, 42);
			INSERT INTO history_hour VALUES ('1101', 0, '1970-01-01', 101, 31.5, 70, 39)
		`);
		const oldTables = ['fetch_run', 'forecast_hour', 'history_hour'];
		const contents = (sqlite: Database.Database) =>
			oldTables.map((table) => ({
				schema: sqlite.prepare('SELECT sql FROM sqlite_master WHERE tbl_name = ?').all(table),
				rows: sqlite.prepare(`SELECT * FROM ${table}`).all()
			}));
		const before = contents(old);
		expect(before.map(({ rows }) => rows.length)).toEqual([2, 2, 1]);
		old.close();
		expect(appTablesIn(path)).toEqual(oldTables);

		const { $client: migrated } = openDb(path);
		expect(contents(migrated)).toEqual(before);
		expect(appTablesIn(path)).toEqual(APP_TABLES);
		migrated.close();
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
