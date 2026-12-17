import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { describe, expect, it } from 'vitest';
import { runNode } from '../testing/spawn.ts';
import { APP_TABLES, appTablesIn } from '../testing/tables.ts';
import { tempDbPath } from '../testing/temp-db.ts';
import { databasePath, openDb } from './client.ts';
import { hourlyFetchRun } from './schema.ts';

const OPEN_DB = "import { openDb } from './src/lib/server/db/client.ts'; openDb(process.argv[1]);";

/** A new database at `path` as the app left it when it had only the first `count` migrations. */
function databaseAt(path: string, count: number) {
	const sqlite = new Database(path);
	sqlite.exec(
		'CREATE TABLE "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)'
	);
	for (const migration of readMigrationFiles({ migrationsFolder: 'drizzle' }).slice(0, count)) {
		for (const statement of migration.sql) sqlite.exec(statement);
		sqlite
			.prepare('INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES (?, ?)')
			.run(migration.hash, migration.folderMillis);
	}
	return sqlite;
}

const WEATHERAPI_TABLES = ['fetch_run', 'forecast_hour', 'history_hour'];
const WEATHERAPI_ROWS = `
	INSERT INTO fetch_run VALUES (7, 100, 1, 101, 102, 'partial', 76, 75, 'boom', 70), (8, 100, 2, 103, NULL, NULL, 0, 0, NULL, 0);
	INSERT INTO forecast_hour VALUES ('1101', 3600, '1970-01-01', 101, 100, 33.5, 60.25, 41), ('1017', 3600, '1970-01-01', 101, 100, 34, 61, 42);
	INSERT INTO history_hour VALUES ('1101', 0, '1970-01-01', 101, 31.5, 70, 39)`;

/** A database at migration 0002, the only version with the tables of both sources, with rows in each. */
function databaseOfBothSources(path: string) {
	const sqlite = databaseAt(path, 3);
	sqlite.exec(`${WEATHERAPI_ROWS};
		INSERT INTO hourly_fetch_run VALUES (3, 3600000, 1, 3600001, 3700000, 'partial', 1, 1, 'boom'), (4, 3600000, 2, 4000000, NULL, NULL, 0, 0, NULL);
		INSERT INTO point_fetch VALUES ('1101', 3600000, 3650123), ('3001', 0, 50123);
		INSERT INTO point_hour VALUES ('1101', 3600, '1970-01-01', 29.5, 80.25), ('1101', 0, '1970-01-01', 28, 81), ('3001', 3600, '1970-01-01', 30, 70)`);
	return sqlite;
}

/** The definition and the rows of each TMD table, and the last id a Fetch Run got. */
const tmdData = (sqlite: Database.Database) => ({
	tables: APP_TABLES.map((table) => ({
		schema: sqlite.prepare('SELECT sql FROM sqlite_master WHERE tbl_name = ?').all(table),
		rows: sqlite.prepare(`SELECT * FROM ${table}`).all()
	})),
	lastRun: sqlite.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'hourly_fetch_run'").get()
});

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

	it('deletes the WeatherAPI tables and leaves every TMD row as it was', () => {
		const path = tempDbPath();
		const old = databaseOfBothSources(path);
		const before = tmdData(old);
		old.close();
		expect(before.tables.map(({ rows }) => rows.length)).toEqual([2, 2, 3]);
		expect(before.lastRun).toEqual({ seq: 4 });
		expect(appTablesIn(path)).toEqual([...WEATHERAPI_TABLES, ...APP_TABLES].sort());

		const { $client: migrated } = openDb(path);
		expect(tmdData(migrated)).toEqual(before);
		expect(appTablesIn(path)).toEqual(APP_TABLES);
		migrated.close();
	});

	it('turns the database of the version before TMD into an empty one', () => {
		const path = tempDbPath();
		const old = databaseAt(path, 2);
		old.exec(WEATHERAPI_ROWS);
		old.close();
		expect(appTablesIn(path)).toEqual(WEATHERAPI_TABLES);

		const { $client: migrated } = openDb(path);
		expect(appTablesIn(path)).toEqual(APP_TABLES);
		expect(tmdData(migrated).tables.map(({ rows }) => rows)).toEqual([[], [], []]);
		migrated.close();
	});

	// Reproduces the web server and a fetch job starting together, on a new file and on one that still
	// has the WeatherAPI tables: both processes read the applied migrations while another connection
	// holds the write lock.
	it.each([
		['a new database', (path: string) => databaseAt(path, 0)],
		['a database of both sources', databaseOfBothSources]
	])('migrates once when two processes open %s together', async (_, create) => {
		const path = tempDbPath();
		const holder = create(path);
		holder.pragma('journal_mode = WAL');
		const rowsOf = (sqlite: Database.Database) =>
			appTablesIn(path).includes('point_hour') ? tmdData(sqlite) : null;
		const before = rowsOf(holder);
		holder.exec('BEGIN IMMEDIATE');
		const opening = [1, 2].map(() => runNode(['--input-type=module', '-e', OPEN_DB, path]));
		await new Promise((resolve) => setTimeout(resolve, 1500));
		holder.exec('ROLLBACK');

		const results = await Promise.all(opening);
		expect(results).toEqual([
			{ status: 0, stdout: '', stderr: '' },
			{ status: 0, stdout: '', stderr: '' }
		]);
		expect(appTablesIn(path)).toEqual(APP_TABLES);
		expect(holder.prepare('SELECT count(*) FROM __drizzle_migrations').pluck().get()).toBe(4);
		if (before) expect(tmdData(holder)).toEqual(before);
		holder.close();
	});

	it('lets a writer commit while a reader has a read open, and the reader keeps its snapshot', () => {
		const path = tempDbPath();
		const reader = openDb(path).$client;
		const writer = openDb(path);
		reader.exec('BEGIN');
		const countRuns = () => reader.prepare('SELECT count(*) FROM hourly_fetch_run').pluck().get();
		expect(countRuns()).toBe(0);

		writer
			.insert(hourlyFetchRun)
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
					'INSERT INTO hourly_fetch_run (scheduled_slot, attempt, started_at, status) VALUES (0, 1, 0, ?)'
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
