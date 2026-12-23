import { FAKE_TMD_TOKEN, startFakeTmd, type FakeTmdRange, type RespondTmd } from './fake-tmd.ts';
import {
	FAKE_WEATHERAPI_KEY,
	startFakeWeatherApi,
	type RespondWeatherApi
} from './fake-weatherapi.ts';
import { runNode, type ProcessResult } from './spawn.ts';

/**
 * Runs the real `pnpm fetch:tmd` entry against a fake TMD and a fake WeatherAPI, into the SQLite file
 * at `databasePath`, on a clock that starts at `now` and moves only when a job waits. `jobs` starts
 * that many at once. `env` with an empty WEATHERAPI_KEY runs it without a key.
 */
export async function runFetchTmdEntry(options: {
	databasePath: string;
	now: Date;
	respond?: RespondTmd;
	respondWeatherApi?: RespondWeatherApi;
	range?: FakeTmdRange;
	jobs?: number;
	env?: Record<string, string>;
}): Promise<{ results: ProcessResult[]; requests: number; weatherApiRequests: number }> {
	const { databasePath, now, respond, respondWeatherApi, range, jobs = 1, env } = options;
	const fake = await startFakeTmd({ now: () => now, respond, range });
	const weatherApi = await startFakeWeatherApi({ now: () => now, respond: respondWeatherApi });
	try {
		const results = await Promise.all(
			Array.from({ length: jobs }, () =>
				runNode(['src/lib/server/fetch/fetch-tmd.ts'], {
					DATABASE_PATH: databasePath,
					TMD_NWP_TOKEN: FAKE_TMD_TOKEN,
					TMD_BASE_URL: fake.baseUrl,
					WEATHERAPI_KEY: FAKE_WEATHERAPI_KEY,
					WEATHERAPI_BASE_URL: weatherApi.baseUrl,
					FIXED_NOW: now.toISOString(),
					...env
				})
			)
		);
		return {
			results,
			requests: fake.requests.length,
			weatherApiRequests: weatherApi.requests.length
		};
	} finally {
		await Promise.all([fake.close(), weatherApi.close()]);
	}
}
