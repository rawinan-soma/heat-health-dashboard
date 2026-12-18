import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';

/** A new database at `path` as the app left it when it had only the first `count` migrations. */
export function databaseAt(path: string, count: number) {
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

export const WEATHERAPI_TABLES = ['fetch_run', 'forecast_hour', 'history_hour'];
export const WEATHERAPI_ROWS = `
	INSERT INTO fetch_run VALUES (7, 100, 1, 101, 102, 'partial', 76, 75, 'boom', 70), (8, 100, 2, 103, NULL, NULL, 0, 0, NULL, 0);
	INSERT INTO forecast_hour VALUES ('1101', 3600, '1970-01-01', 101, 100, 33.5, 60.25, 41), ('1017', 3600, '1970-01-01', 101, 100, 34, 61, 42);
	INSERT INTO history_hour VALUES ('1101', 0, '1970-01-01', 101, 31.5, 70, 39)`;

/** The database of the version before TMD, with rows in each of its tables. */
export function databaseOfWeatherApi(path: string) {
	const sqlite = databaseAt(path, 2);
	sqlite.exec(WEATHERAPI_ROWS);
	return sqlite;
}

/** Every row of the WeatherAPI tables in the file at `path`. Throws when a table is gone. */
export function weatherApiRowsIn(path: string) {
	const sqlite = new Database(path, { readonly: true });
	try {
		return WEATHERAPI_TABLES.map((table) => sqlite.prepare(`SELECT * FROM ${table}`).all());
	} finally {
		sqlite.close();
	}
}
