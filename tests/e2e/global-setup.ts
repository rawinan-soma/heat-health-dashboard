import { runFetchEntry } from '../../src/lib/server/testing/fetch-entry.ts';
import { FETCHED_DATABASE_PATH } from './database.ts';
import { respond } from './scenario.ts';

/** Playwright starts the web servers first, so the fetch writes into a database already served. */
export default async function globalSetup() {
	const result = await runFetchEntry({ databasePath: FETCHED_DATABASE_PATH, respond });
	if (result.status !== 0) {
		throw new Error(`the fetch entry failed (${result.status}): ${result.stdout}${result.stderr}`);
	}
}
