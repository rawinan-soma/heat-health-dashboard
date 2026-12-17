import { afterEach, expect, it, vi } from 'vitest';
import { init } from './hooks.server.ts';
import { databaseOfWeatherApi, weatherApiRowsIn } from './lib/server/testing/old-database.ts';
import { tempDbPath } from './lib/server/testing/temp-db.ts';

afterEach(() => vi.unstubAllEnvs());

// The old version accepted FORECAST_DAYS=3. Opening its database deletes its data for good.
it.each([
	['FORECAST_DAYS', '3'],
	['FIXED_NOW', 'soon']
])('refuses to start with %s=%s and leaves the old data as it was', (name, value) => {
	const path = tempDbPath();
	databaseOfWeatherApi(path).close();
	const before = weatherApiRowsIn(path);
	expect(before.map((rows) => rows.length)).toEqual([2, 2, 1]);
	vi.stubEnv('DATABASE_PATH', path);
	vi.stubEnv(name, value);

	expect(() => init()).toThrow(name);
	expect(weatherApiRowsIn(path)).toEqual(before);
});
