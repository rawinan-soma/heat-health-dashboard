import type { Coordinates } from '../fetch/weatherapi.ts';
import { FAKE_WEATHERAPI_KEY, startFakeWeatherApi, type FakeForecast } from './fake-weatherapi.ts';
import { runNode, type ProcessResult } from './spawn.ts';

/**
 * Runs the real fetch entry, the command the `fetch` service runs, against a fake WeatherAPI and
 * into the SQLite file at `databasePath`. Tests, the Playwright global setup and manual checks use
 * it to fill a database the way production does, without the real API or its key.
 */
export async function runFetchEntry(options: {
	databasePath: string;
	respond?: (at: Coordinates) => FakeForecast;
	/** Stops the clock of the fetch and the fake at this instant (see clock.ts). */
	now?: Date;
	env?: Record<string, string>;
}): Promise<ProcessResult & { requests: number }> {
	const { now } = options;
	const fake = await startFakeWeatherApi({
		respond: options.respond,
		now: now ? () => now : undefined
	});
	try {
		const result = await runNode(['src/lib/server/fetch/main.ts'], {
			DATABASE_PATH: options.databasePath,
			WEATHERAPI_KEY: FAKE_WEATHERAPI_KEY,
			WEATHERAPI_BASE_URL: fake.baseUrl,
			...(now ? { FIXED_NOW: now.toISOString() } : {}),
			...options.env
		});
		return { ...result, requests: fake.requests.length };
	} finally {
		await fake.close();
	}
}
