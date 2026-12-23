import Database from 'better-sqlite3';

/** The tables the migrations leave, sorted by name. */
export const APP_TABLES = [
	'hourly_fetch_run',
	'point_fetch',
	'point_hour',
	'weatherapi_fetch_run',
	'weatherapi_point_day'
];

/** Every table in the SQLite file at `path` but SQLite's and drizzle's own, sorted by name. */
export function appTablesIn(path: string): string[] {
	const sqlite = new Database(path, { readonly: true, fileMustExist: true });
	try {
		const names = sqlite
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
			.pluck()
			.all() as string[];
		return names.filter((name) => !name.startsWith('sqlite_') && name !== '__drizzle_migrations');
	} finally {
		sqlite.close();
	}
}
