import { resolve } from 'node:path';

/** The web server on this database starts empty and stays empty, as on a first deploy. */
export const E2E_DATABASE_PATH = resolve('.e2e/heat-health.db');
export const E2E_PORT = 4173;
export const E2E_URL = `http://127.0.0.1:${E2E_PORT}`;
/**
 * The folder the empty database's server reads the Dashboard Image from. The global setup puts an
 * image there and runs the job, which removes it: the page shows no Forecast Set.
 */
export const E2E_IMAGE_DIR = resolve('.e2e/empty-image');

/** The global setup fills this database by running the real fetch entry against a fake WeatherAPI. */
export const FETCHED_DATABASE_PATH = resolve('.e2e/fetched.db');
export const FETCHED_PORT = 4174;
export const FETCHED_URL = `http://127.0.0.1:${FETCHED_PORT}`;

/** The servers' stopped clock: 12:00 Asia/Bangkok on 2026-12-13. */
export const FETCHED_NOW = new Date('2026-12-13T05:00:00Z');

/**
 * The fetch's clock: 06:01 Asia/Bangkok the same day, one minute into the 06:00 slot. A fetch
 * makes attempts only within the hour after its slot, so it cannot run at FETCHED_NOW.
 */
export const FETCH_AT = new Date('2026-12-12T23:01:00Z');

/**
 * The global setup fills this database with a fetch at 06:01 Asia/Bangkok the day before, 30
 * hours before FETCHED_NOW, and its server runs at FETCHED_NOW, so its only Forecast Set has
 * expired.
 */
export const EXPIRED_DATABASE_PATH = resolve('.e2e/expired.db');
export const EXPIRED_PORT = 4175;
export const EXPIRED_URL = `http://127.0.0.1:${EXPIRED_PORT}`;
export const EXPIRED_FETCH_AT = new Date(FETCH_AT.getTime() - 24 * 60 * 60 * 1000);
/** As E2E_IMAGE_DIR, for the expired database's server. */
export const EXPIRED_IMAGE_DIR = resolve('.e2e/expired-image');

/**
 * The global setup fills this database with a fetch at 18:01 Asia/Bangkok on 2026-12-12, makes the
 * Dashboard Image of that Fetch Run into STALE_IMAGE_DIR, then fetches again at FETCH_AT. Its
 * server runs at FETCHED_NOW, so the image shows a Fetch Run older than the latest with a status.
 */
export const STALE_DATABASE_PATH = resolve('.e2e/stale.db');
export const STALE_PORT = 4181;
export const STALE_URL = `http://127.0.0.1:${STALE_PORT}`;
export const STALE_FIRST_FETCH_AT = new Date(FETCH_AT.getTime() - 12 * 60 * 60 * 1000);
export const STALE_IMAGE_DIR = resolve('.e2e/stale-image');

/**
 * The fetched database again, served at 05:01 Asia/Bangkok the next morning, 23 hours after its
 * fetch: the set has not expired, so today 2026-12-14 has an Outlook, but yesterday 12-13 has no
 * history, only 12-12 does.
 */
export const NEXT_MORNING_NOW = new Date(FETCH_AT.getTime() + 23 * 60 * 60 * 1000);
export const NEXT_MORNING_PORT = 4180;
export const NEXT_MORNING_URL = `http://127.0.0.1:${NEXT_MORNING_PORT}`;

/** The fetched database again, served with FORECAST_DAYS=3, one more day than its set holds. */
export const THREE_DAYS_PORT = 4176;
export const THREE_DAYS_URL = `http://127.0.0.1:${THREE_DAYS_PORT}`;

/**
 * The global setup fills this database with a fetch at 06:01 Asia/Bangkok on 2026-12-09, 12-10,
 * 12-12 and 12-13, each of which appends its yesterday's history. There is no fetch on 12-11, so
 * the trend of 12-13 has history for four of its five days and none for 12-10. 10 Provinces lack
 * the history of 12-11 (trendRespond), at most what a trend day may lack, so it keeps its point.
 */
export const TREND_DATABASE_PATH = resolve('.e2e/trend.db');
export const TREND_PORT = 4177;
export const TREND_URL = `http://127.0.0.1:${TREND_PORT}`;
export const TREND_FETCHES_AT = fetchesDaysBefore([4, 3, 1, 0]);

/** FETCH_AT on each of the given days before it. */
function fetchesDaysBefore(days: number[]): Date[] {
	return days.map((daysBefore) => new Date(FETCH_AT.getTime() - daysBefore * 24 * 60 * 60 * 1000));
}

/**
 * The quality gates' full page: the global setup fills this database with a fetch at 06:01
 * Asia/Bangkok on each of the five days up to FETCHED_NOW, every Point answering the recorded
 * sample. Its set holds all 126 Points and its trend has all five days of history, so the server
 * renders the most the page can show.
 */
export const FULL_DATABASE_PATH = resolve('.e2e/full.db');
export const FULL_PORT = 4178;
export const FULL_URL = `http://127.0.0.1:${FULL_PORT}`;
export const FULL_FETCHES_AT = fetchesDaysBefore([4, 3, 2, 1, 0]);

/**
 * The global setup fills this database with a fetch at FETCH_AT whose days lack hours
 * (shortDaysRespond), and its server runs at FETCHED_NOW.
 */
export const SHORT_DAYS_DATABASE_PATH = resolve('.e2e/short-days.db');
export const SHORT_DAYS_PORT = 4182;
export const SHORT_DAYS_URL = `http://127.0.0.1:${SHORT_DAYS_PORT}`;

/** The port of the servers the render-time gate starts on the full database, one at a time. */
export const RENDER_TIME_PORT = 4179;

/**
 * The folder the fetched database's server reads the Dashboard Image from. The global setup runs
 * the real `dashboard-image` entry against that server's render page and writes the image here.
 */
export const IMAGE_DIR = resolve('.e2e/dashboard-image');
/** The name of the image the job makes of the 06:00 slot of 2026-12-13. */
export const IMAGE_FILE_NAME = 'heat-health-2026-12-13-0600.jpg';

/** The public address the render page prints on the image. */
export const SITE_URL = 'https://heat.example.org';
