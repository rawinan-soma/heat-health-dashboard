import Database from 'better-sqlite3';

export const APP_TABLES = [
	'fetch_run',
	'forecast_hour',
	'history_hour',
	'hourly_fetch_run',
	'point_fetch',
	'point_hour'
];

/** The app's tables that exist in the SQLite file at `path`, sorted by name. */
export function appTablesIn(path: string): string[] {
	const sqlite = new Database(path, { readonly: true, fileMustExist: true });
	try {
		const names = sqlite
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
			.pluck()
			.all() as string[];
		return names.filter((name) => APP_TABLES.includes(name));
	} finally {
		sqlite.close();
	}
}
