import { runFetchEntry } from '../../src/lib/server/testing/fetch-entry.ts';
import {
	EXPIRED_DATABASE_PATH,
	EXPIRED_FETCH_AT,
	FETCH_AT,
	FETCHED_DATABASE_PATH
} from './database.ts';
import { respond } from './scenario.ts';

/** Playwright starts the web servers first, so the fetches write into databases already served. */
export default async function globalSetup() {
	for (const [databasePath, now] of [
		[FETCHED_DATABASE_PATH, FETCH_AT],
		[EXPIRED_DATABASE_PATH, EXPIRED_FETCH_AT]
	] as const) {
		const result = await runFetchEntry({ databasePath, respond, now });
		if (result.status !== 0) {
			throw new Error(
				`the fetch entry failed (${result.status}): ${result.stdout}${result.stderr}`
			);
		}
	}
}
