import { dateBkk } from '../../src/lib/server/bangkok-time.ts';
import { loadDashboard } from '../../src/lib/server/dashboard.ts';
import { openDb } from '../../src/lib/server/db/client.ts';
import { runFetchEntry } from '../../src/lib/server/testing/fetch-entry.ts';
import { runFetchTmdEntry } from '../../src/lib/server/testing/fetch-tmd-entry.ts';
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
	GAP_DATABASE_PATH,
	GAP_FETCHES_AT,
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
import { gapRespond, respond, shortDaysRespond, staleRespond, trendRespond } from './scenario.ts';

/** Playwright starts the web servers first, so the fetches write into databases already served. */
export default async function globalSetup() {
	await fetchWeatherApiInto(FETCHED_DATABASE_PATH);
	const [gapDay, gapNow] = GAP_FETCHES_AT;
	const fetches = [
		{ databasePath: FETCHED_DATABASE_PATH, now: FETCH_AT, respond },
		{ databasePath: EXPIRED_DATABASE_PATH, now: EXPIRED_FETCH_AT, respond },
		...TREND_FETCHES_AT.map((now) => ({
			databasePath: TREND_DATABASE_PATH,
			now,
			respond: trendRespond(dateBkk(now))
		})),
		...FULL_FETCHES_AT.map((now) => ({ databasePath: FULL_DATABASE_PATH, now })),
		{ databasePath: GAP_DATABASE_PATH, now: gapDay, respond: gapRespond },
		{ databasePath: GAP_DATABASE_PATH, now: gapNow },
		{ databasePath: STALE_DATABASE_PATH, now: STALE_FIRST_FETCH_AT },
		{ databasePath: SHORT_DAYS_DATABASE_PATH, now: FETCH_AT, respond: shortDaysRespond }
	];
	for (const fetch of fetches) await fetchInto(fetch);

	await makeImage(FETCHED_URL, IMAGE_DIR);
	await leaveTemporaryFile(IMAGE_DIR);
	await makeImage(FETCHED_URL, IMAGE_DIR);
	await makeImage(STALE_URL, STALE_IMAGE_DIR);
	await fetchInto({ databasePath: STALE_DATABASE_PATH, now: FETCH_AT, respond: staleRespond });
	for (const [url, dir] of [
		[EXPIRED_URL, EXPIRED_IMAGE_DIR],
		[E2E_URL, E2E_IMAGE_DIR]
	]) {
		await copyImage(IMAGE_DIR, dir);
		await leaveTemporaryFile(dir);
		await makeImage(url, dir);
	}

	expectFullPage(FULL_DATABASE_PATH);
}

async function fetchInto(fetch: Parameters<typeof runFetchTmdEntry>[0]) {
	const [result] = (await runFetchTmdEntry(fetch)).results;
	if (result.status !== 0) {
		throw new Error(`the TMD fetch failed (${result.status}): ${result.stdout}${result.stderr}`);
	}
}

/** Fills the WeatherAPI job's own tables, every value hotter than any the TMD fetches bring. */
async function fetchWeatherApiInto(databasePath: string) {
	const { status, stdout, stderr } = await runFetchEntry({
		databasePath,
		now: FETCH_AT,
		respond: () => ({ kind: 'sample', tempOffsetC: 8 })
	});
	if (status !== 0) throw new Error(`the WeatherAPI fetch failed (${status}): ${stdout}${stderr}`);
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
 * Throws unless every Province and every day has a value at FETCHED_NOW. The quality gates measure
 * this database as the fullest page, which only the fake's answers make true.
 */
function expectFullPage(databasePath: string) {
	const db = openDb(databasePath);
	try {
		const { missingProvinces, forecast, trend } = loadDashboard(db, () => FETCHED_NOW, 2);
		const empty = [...trend, ...forecast].filter((day) => day.reading === null);
		if (missingProvinces > 0 || empty.length > 0) {
			throw new Error(
				`the full database lacks ${missingProvinces} Provinces today and the days ${empty.map((day) => day.date)}`
			);
		}
	} finally {
		db.$client.close();
	}
}
