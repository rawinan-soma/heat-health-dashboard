import { eq } from 'drizzle-orm';
import { points } from '../../src/lib/reference/index.ts';
import { openDb } from '../../src/lib/server/db/client.ts';
import { forecastHour } from '../../src/lib/server/db/schema.ts';
import { latestForecastSet } from '../../src/lib/server/forecast-set.ts';
import { runFetchEntry } from '../../src/lib/server/testing/fetch-entry.ts';
import {
	E2E_IMAGE_DIR,
	E2E_URL,
	EXPIRED_DATABASE_PATH,
	EXPIRED_FETCH_AT,
	EXPIRED_IMAGE_DIR,
	EXPIRED_URL,
	FETCH_AT,
	FETCHED_DATABASE_PATH,
	FETCHED_NOW,
	FETCHED_URL,
	FULL_DATABASE_PATH,
	FULL_FETCHES_AT,
	IMAGE_DIR,
	SHORT_DAYS_DATABASE_PATH,
	STALE_DATABASE_PATH,
	STALE_FIRST_FETCH_AT,
	STALE_IMAGE_DIR,
	STALE_URL,
	TREND_DATABASE_PATH,
	TREND_FETCHES_AT
} from './database.ts';
import { copyImage, leaveTemporaryFile, runDashboardImage } from './image-job.ts';
import { respond, shortDaysRespond, trendRespond } from './scenario.ts';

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
		...FULL_FETCHES_AT.map((now) => ({ databasePath: FULL_DATABASE_PATH, now })),
		{ databasePath: STALE_DATABASE_PATH, now: STALE_FIRST_FETCH_AT },
		{ databasePath: SHORT_DAYS_DATABASE_PATH, now: FETCH_AT, respond: shortDaysRespond }
	];
	for (const fetch of fetches) await fetchInto(fetch);

	await makeImage(FETCHED_URL, IMAGE_DIR);
	await leaveTemporaryFile(IMAGE_DIR);
	await makeImage(FETCHED_URL, IMAGE_DIR);
	await makeImage(STALE_URL, STALE_IMAGE_DIR);
	await fetchInto({ databasePath: STALE_DATABASE_PATH, now: FETCH_AT });
	for (const [url, dir] of [
		[EXPIRED_URL, EXPIRED_IMAGE_DIR],
		[E2E_URL, E2E_IMAGE_DIR]
	]) {
		await copyImage(IMAGE_DIR, dir);
		await leaveTemporaryFile(dir);
		await makeImage(url, dir);
	}

	const missing = pointsMissingFromSet(FULL_DATABASE_PATH);
	if (missing.length) {
		throw new Error(
			`the full database's Forecast Set lacks ${missing.length} of ${points.length} Points: ${missing.join(', ')}`
		);
	}
}

async function fetchInto(fetch: Parameters<typeof runFetchEntry>[0]) {
	const result = await runFetchEntry(fetch);
	if (result.status !== 0) {
		throw new Error(`the fetch entry failed (${result.status}): ${result.stdout}${result.stderr}`);
	}
}

/** Runs the real `dashboard-image` entry against a server's render page, into its image folder. */
async function makeImage(url: string, dir: string) {
	const image = await runDashboardImage({
		DASHBOARD_IMAGE_URL: `${url}/dashboard-image`,
		DASHBOARD_IMAGE_DIR: dir
	});
	if (image.status !== 0) {
		throw new Error(`the dashboard-image entry failed (${image.status}): ${image.stderr}`);
	}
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
