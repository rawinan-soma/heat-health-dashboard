import { runFetchEntry } from '../../src/lib/server/testing/fetch-entry.ts';
import {
	EXPIRED_DATABASE_PATH,
	EXPIRED_FETCH_AT,
	FETCHED_DATABASE_PATH,
	FETCHED_NOW
} from './database.ts';
import { respond } from './scenario.ts';

/** Playwright starts the web servers first, so the fetches write into databases already served. */
export default async function globalSetup() {
	for (const [databasePath, now] of [
		[FETCHED_DATABASE_PATH, FETCHED_NOW],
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
