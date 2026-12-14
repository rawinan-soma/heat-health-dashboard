import { runFetchEntry } from '../../src/lib/server/testing/fetch-entry.ts';
import {
	EXPIRED_DATABASE_PATH,
	EXPIRED_FETCH_AT,
	FETCH_AT,
	FETCHED_DATABASE_PATH,
	FULL_DATABASE_PATH,
	FULL_FETCHES_AT,
	TREND_DATABASE_PATH,
	TREND_FETCHES_AT
} from './database.ts';
import { respond, trendRespond } from './scenario.ts';

/** Playwright starts the web servers first, so the fetches write into databases already served. */
export default async function globalSetup() {
	const fetches = [
		{ databasePath: FETCHED_DATABASE_PATH, now: FETCH_AT, respond },
		{ databasePath: EXPIRED_DATABASE_PATH, now: EXPIRED_FETCH_AT, respond },
		...TREND_FETCHES_AT.map((now) => ({
			databasePath: TREND_DATABASE_PATH,
			now,
			respond: trendRespond
		})),
		...FULL_FETCHES_AT.map((now) => ({ databasePath: FULL_DATABASE_PATH, now }))
	];
	for (const fetch of fetches) {
		const result = await runFetchEntry(fetch);
		if (result.status !== 0) {
			throw new Error(
				`the fetch entry failed (${result.status}): ${result.stdout}${result.stderr}`
			);
		}
	}
}
