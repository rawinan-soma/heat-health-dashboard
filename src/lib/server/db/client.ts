import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.ts';

export type Db = ReturnType<typeof openDb>;

/**
 * Opens the SQLite file and brings its schema up to date. The web server and the fetch job run in
 * separate containers on one file, so WAL lets the page read while a fetch writes, and the busy
 * timeout makes a writer wait for the other instead of failing.
 */
export function openDb(path: string, migrationsFolder = 'drizzle') {
	const sqlite = new Database(path);
	sqlite.pragma('journal_mode = WAL');
	sqlite.pragma('busy_timeout = 5000');
	const db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder });
	return db;
}

export function databasePath(env: Record<string, string | undefined> = process.env): string {
	const path = env.DATABASE_PATH;
	if (!path) throw new Error('DATABASE_PATH is not set');
	return path;
}
