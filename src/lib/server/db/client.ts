import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import * as schema from './schema.ts';

export type Db = ReturnType<typeof openDb>;

/**
 * Opens the SQLite file and brings its schema up to date. The web server and the fetch job run in
 * separate containers on one file, so WAL lets the page read while a fetch writes, and the busy
 * timeout makes a writer wait for the other instead of failing.
 */
export function openDb(path: string) {
	const sqlite = new Database(path);
	sqlite.pragma('busy_timeout = 5000');
	sqlite.pragma('journal_mode = WAL');
	migrate(sqlite);
	return drizzle(sqlite, { schema });
}

/**
 * Applies the drizzle-kit migrations that are not applied yet, in one transaction that holds the
 * write lock from the start. drizzle-orm's own migrate() reads which migrations are applied before
 * it takes the lock, so a web server and a fetch job that start together on a new file both apply
 * the first migration and one of them fails. The bookkeeping table stays drizzle's own.
 */
function migrate(sqlite: Database.Database) {
	const migrations = readMigrationFiles({ migrationsFolder: 'drizzle' });
	sqlite
		.transaction(() => {
			sqlite.exec(
				'CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)'
			);
			const lastApplied = sqlite
				.prepare('SELECT max(created_at) FROM "__drizzle_migrations"')
				.pluck()
				.get() as number | null;
			const record = sqlite.prepare(
				'INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES (?, ?)'
			);
			for (const migration of migrations) {
				if (lastApplied !== null && migration.folderMillis <= Number(lastApplied)) continue;
				for (const statement of migration.sql) sqlite.exec(statement);
				record.run(migration.hash, migration.folderMillis);
			}
		})
		.immediate();
}

export function databasePath(env: Record<string, string | undefined> = process.env): string {
	const path = env.DATABASE_PATH;
	if (!path) throw new Error('DATABASE_PATH is not set');
	return path;
}
