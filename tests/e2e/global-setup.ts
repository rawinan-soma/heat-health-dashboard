import { eq } from 'drizzle-orm';
import { points } from '../../src/lib/reference/index.ts';
import { openDb } from '../../src/lib/server/db/client.ts';
import { forecastHour } from '../../src/lib/server/db/schema.ts';
import { latestForecastSet } from '../../src/lib/server/forecast-set.ts';
import { runFetchEntry } from '../../src/lib/server/testing/fetch-entry.ts';
import { runNode } from '../../src/lib/server/testing/spawn.ts';
import {
	EXPIRED_DATABASE_PATH,
	EXPIRED_FETCH_AT,
	FETCH_AT,
	FETCHED_DATABASE_PATH,
	FETCHED_NOW,
	FETCHED_URL,
	FULL_DATABASE_PATH,
	FULL_FETCHES_AT,
	IMAGE_DIR,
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
	const image = await runNode(['src/lib/server/dashboard-image-job/main.ts'], {
		...browserEnv(),
		DASHBOARD_IMAGE_URL: `${FETCHED_URL}/dashboard-image`,
		DASHBOARD_IMAGE_DIR: IMAGE_DIR
	});
	if (image.status !== 0) {
		throw new Error(`the dashboard-image entry failed (${image.status}): ${image.stderr}`);
	}
	const missing = pointsMissingFromSet(FULL_DATABASE_PATH);
	if (missing.length) {
		throw new Error(
			`the full database's Forecast Set lacks ${missing.length} of ${points.length} Points: ${missing.join(', ')}`
		);
	}
}

/** Where Playwright finds its browsers, for the entry's process, which gets no other environment. */
function browserEnv(): Record<string, string> {
	const { HOME, PLAYWRIGHT_BROWSERS_PATH } = process.env;
	return {
		...(HOME ? { HOME } : {}),
		...(PLAYWRIGHT_BROWSERS_PATH ? { PLAYWRIGHT_BROWSERS_PATH } : {})
	};
}

/**
 * The Points the Forecast Set on show at FETCHED_NOW lacks. The quality gates measure the full
 * database as the page with every Point, which only the fake's answers make true.
 */
function pointsMissingFromSet(databasePath: string): string[] {
	const db = openDb(databasePath);
	try {
		const set = latestForecastSet(db, () => FETCHED_NOW);
		if (!set) return points.map((point) => point.dist_code);
		const inSet = new Set(
			db
				.selectDistinct({ pointId: forecastHour.pointId })
				.from(forecastHour)
				.where(eq(forecastHour.scheduledSlot, set.scheduledSlot))
				.all()
				.map((row) => row.pointId)
		);
		return points.map((point) => point.dist_code).filter((code) => !inSet.has(code));
	} finally {
		db.$client.close();
	}
}
