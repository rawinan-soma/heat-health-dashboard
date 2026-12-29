import { resolve } from 'node:path';

/** The web server on this database starts empty and stays empty, as on a first deploy. */
export const E2E_DATABASE_PATH = resolve('.e2e/heat-health.db');
export const E2E_PORT = 4173;
export const E2E_URL = `http://127.0.0.1:${E2E_PORT}`;
/**
 * The folder the empty database's server reads the Dashboard Image from. The global setup puts an
 * image there and runs the job, which removes it: the page shows no forecast.
 */
export const E2E_IMAGE_DIR = resolve('.e2e/empty-image');

/** The global setup fills this database with the real TMD fetch entry against the fake. */
export const FETCHED_DATABASE_PATH = resolve('.e2e/fetched.db');
export const FETCHED_PORT = 4174;
export const FETCHED_URL = `http://127.0.0.1:${FETCHED_PORT}`;

/**
 * The servers' stopped clock: 08:00 Asia/Bangkok on 2026-12-13, 2 hours after the slot of FETCH_AT,
 * so /health answers 200.
 */
export const FETCHED_NOW = new Date('2026-12-13T01:00:00Z');

/** The fetch's clock: 06:01 Asia/Bangkok the same day, one minute into the 06:00 slot. */
export const FETCH_AT = new Date('2026-12-12T23:01:00Z');

/**
 * The global setup fills this database with a fetch at 06:01 Asia/Bangkok the day before, 26
 * hours before FETCHED_NOW, and its server runs at FETCHED_NOW, so every Point has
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
 * Dashboard Image of that Fetch Run into STALE_IMAGE_DIR, then fetches again at FETCH_AT, where 3
 * Provinces fail (staleRespond). Its server runs at FETCHED_NOW, so the image shows a Fetch Run
 * older than the latest with a status, and those 3 Provinces show the values of the first fetch.
 */
export const STALE_DATABASE_PATH = resolve('.e2e/stale.db');
export const STALE_PORT = 4181;
export const STALE_URL = `http://127.0.0.1:${STALE_PORT}`;
export const STALE_FIRST_FETCH_AT = new Date(FETCH_AT.getTime() - 12 * 60 * 60 * 1000);
export const STALE_IMAGE_DIR = resolve('.e2e/stale-image');

/**
 * The fetched database again, served at 05:01 Asia/Bangkok the next morning, 23 hours after its
 * fetch: no Point has expired, so today 2026-12-14 has an Outlook, and yesterday 12-13, the first
 * day fetched, is the one day of the trend.
 */
export const NEXT_MORNING_NOW = new Date(FETCH_AT.getTime() + 23 * 60 * 60 * 1000);
export const NEXT_MORNING_PORT = 4180;
export const NEXT_MORNING_URL = `http://127.0.0.1:${NEXT_MORNING_PORT}`;

/**
 * The global setup fills this database with a fetch at 06:01 Asia/Bangkok on 2026-12-11 that brings
 * that day alone, and one at FETCH_AT. Its server runs at FETCHED_NOW without an image folder, so
 * the trend has 12-11 and lacks yesterday.
 */
export const GAP_DATABASE_PATH = resolve('.e2e/gap.db');
export const GAP_PORT = 4176;
export const GAP_URL = `http://127.0.0.1:${GAP_PORT}`;
export const GAP_FETCHES_AT = fetchesDaysBefore([2, 0]);

/**
 * The global setup fills this database with a fetch at 06:01 Asia/Bangkok on 2026-12-08, 12-09,
 * 12-11, 12-12 and 12-13, each before the last bringing its own day alone (trendRespond). There is
 * no fetch on 12-10, so the trend of 12-13 has four of its five days. 10 Provinces lack 12-11, at
 * most what a trend day may lack, so it keeps its point.
 */
export const TREND_DATABASE_PATH = resolve('.e2e/trend.db');
export const TREND_PORT = 4177;
export const TREND_URL = `http://127.0.0.1:${TREND_PORT}`;
export const TREND_FETCHES_AT = fetchesDaysBefore([5, 4, 2, 1, 0]);

/** FETCH_AT on each of the given days before it. */
function fetchesDaysBefore(days: number[]): Date[] {
	return days.map((daysBefore) => new Date(FETCH_AT.getTime() - daysBefore * 24 * 60 * 60 * 1000));
}

/**
 * The quality gates' full page: the global setup fills this database with a fetch at 06:01
 * Asia/Bangkok on FETCHED_NOW's day and each of the five days before, every Point answering the
 * recorded sample. Every Point has a value on every day, so the server renders the most the page can
 * show.
 */
export const FULL_DATABASE_PATH = resolve('.e2e/full.db');
export const FULL_PORT = 4178;
export const FULL_URL = `http://127.0.0.1:${FULL_PORT}`;
export const FULL_FETCHES_AT = fetchesDaysBefore([5, 4, 3, 2, 1, 0]);

/**
 * The global setup fills this database with a fetch at FETCH_AT whose days lack hours
 * (shortDaysRespond), and its server runs at FETCHED_NOW.
 */
export const SHORT_DAYS_DATABASE_PATH = resolve('.e2e/short-days.db');
export const SHORT_DAYS_PORT = 4182;
export const SHORT_DAYS_URL = `http://127.0.0.1:${SHORT_DAYS_PORT}`;

/**
 * The global setup fills this database with a fetch at FETCH_AT that gives each Region its own
 * weather and fails three of the five Provinces of ตะวันตก (regionsRespond). Its server runs at
 * FETCHED_NOW.
 */
export const REGIONS_DATABASE_PATH = resolve('.e2e/regions.db');
export const REGIONS_PORT = 4184;
export const REGIONS_URL = `http://127.0.0.1:${REGIONS_PORT}`;

/** forecast-days.test.ts serves the fetched database here with fewer forecast days. */
export const FEWER_DAYS_PORT = 4183;

/** today-cards.test.ts serves a database of its own here, where no Province reaches a Risk Level. */
export const COOL_PORT = 4185;

/**
 * A copy of the full database with a year of older hours, which the render-time gate makes and
 * starts its own servers on, one at a time.
 */
export const FULL_YEAR_DATABASE_PATH = resolve('.e2e/full-year.db');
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
