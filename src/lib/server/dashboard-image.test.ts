import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDashboard } from './dashboard.ts';
import {
	dashboardImageStatus,
	imageFileName,
	imageOnShow,
	META_FILE,
	readImageMeta,
	type DashboardImageMeta
} from './dashboard-image.ts';
import { openDb, type Db } from './db/client.ts';
import { hourlyFetchRun } from './db/schema.ts';
import { finishRun } from './testing/finish-run.ts';
import { tempDbPath } from './testing/temp-db.ts';
import { GET as download } from '../../routes/dashboard-image.jpg/+server.ts';
import { GET as health } from '../../routes/health/+server.ts';

const FORECAST_DAYS = 2;
// 06:00 Asia/Bangkok on 2026-12-13, which is 23:00 UTC the day before.
const slot = new Date('2026-12-12T23:00:00Z');
const fetchedAt = new Date('2026-12-12T23:01:00Z');
const now = new Date('2026-12-13T05:00:00Z');

const MIDDAY = [10, 11, 12, 13, 14, 15, 16, 17, 18];
const PHITSANULOK = '6501';

/** Finishes a Fetch Run that brought Phitsanulok all of today's values, or none. */
function finish(db: Db, at = fetchedAt, hours = MIDDAY): number {
	return finishRun(db, {
		slot,
		fetchedAt: at,
		hours: hours.map((hour) => ({
			pointId: PHITSANULOK,
			day: '2026-12-13',
			hour,
			tempC: 34,
			humidity: 60
		}))
	});
}

/** When `finish` ran at `fetchedAt`, the image it led to expires. */
const expiry = new Date(fetchedAt.getTime() + 24 * 60 * 60_000);

const imageOf = (fetchRunId: number): DashboardImageMeta => ({
	fetchRunId,
	scheduledSlot: slot,
	forecastExpiresAt: expiry,
	fileName: imageFileName(slot)
});

function statusAt(db: Db, meta: DashboardImageMeta | null, at = now) {
	const dashboard = loadDashboard(db, () => at, FORECAST_DAYS);
	return dashboardImageStatus(meta, dashboard.latestRun, at);
}

describe('dashboardImageStatus', () => {
	it('is ready, with the slot time and file name, while the image shows the latest finished Fetch Run', () => {
		const db = openDb(tempDbPath());
		const run = finish(db);
		expect(statusAt(db, imageOf(run))).toEqual({
			state: 'ready',
			slotTime: '06:00',
			fileName: 'heat-health-2026-12-13-0600.jpg'
		});
	});

	it('is not ready without an image', () => {
		const db = openDb(tempDbPath());
		finish(db);
		expect(statusAt(db, null)).toEqual({ state: 'not-ready' });
	});

	it('is not ready once a later Fetch Run has finished', () => {
		const db = openDb(tempDbPath());
		const run = finish(db);
		finish(db, new Date(fetchedAt.getTime() + 15 * 60_000));
		expect(statusAt(db, imageOf(run))).toEqual({ state: 'not-ready' });
	});

	it('stays ready while a later Fetch Run has no status yet', () => {
		const db = openDb(tempDbPath());
		const run = finish(db);
		db.insert(hourlyFetchRun)
			.values({
				scheduledSlot: slot,
				attempt: 2,
				startedAt: new Date(fetchedAt.getTime() + 60_000)
			})
			.run();
		expect(statusAt(db, imageOf(run)).state).toBe('ready');
	});

	it('is not ready after a run that fetched nothing, though the values shown are the same', () => {
		const db = openDb(tempDbPath());
		const run = finish(db);
		const values = loadDashboard(db, () => now, FORECAST_DAYS).provinces;
		finish(db, new Date(fetchedAt.getTime() + 15 * 60_000), []);
		expect(loadDashboard(db, () => now, FORECAST_DAYS).provinces).toEqual(values);
		expect(statusAt(db, imageOf(run))).toEqual({ state: 'not-ready' });
	});
});

describe('the 24-hour edge of the first Point on the image', () => {
	/** Phitsanulok at `fetchedAt` and Phra Nakhon an hour later, as one image shows them. */
	function twoPoints() {
		const db = openDb(tempDbPath());
		finish(db);
		const run = finishRun(db, {
			slot,
			fetchedAt: new Date(fetchedAt.getTime() + 60 * 60_000),
			hours: MIDDAY.map((hour) => ({
				pointId: '1001',
				day: '2026-12-13',
				hour,
				tempC: 34,
				humidity: 60
			}))
		});
		return { db, run };
	}

	it('is the expiry the page gives while neither Point has expired', () => {
		const { db } = twoPoints();
		expect(loadDashboard(db, () => now, FORECAST_DAYS).firstExpiry).toEqual(expiry);
	});

	it('leaves the image ready at that instant, and not 1 ms later, though another Point has not expired', () => {
		const { db, run } = twoPoints();
		expect(statusAt(db, imageOf(run), expiry).state).toBe('ready');
		const late = new Date(expiry.getTime() + 1);
		expect(loadDashboard(db, () => late, FORECAST_DAYS).fetchFailedBanner).toBe(false);
		expect(statusAt(db, imageOf(run), late)).toEqual({ state: 'not-ready' });
	});
});

/** An image folder whose metadata the server cannot use, beside a good JPG. */
const brokenMeta = {
	'unreadable (a folder in its place)': (dir: string) => mkdirSync(join(dir, META_FILE)),
	'not JSON': (dir: string) => writeFileSync(join(dir, META_FILE), '{"fetchRunId": 1,'),
	'a file name outside the image folder': (dir: string) =>
		writeFileSync(join(dir, META_FILE), JSON.stringify({ ...imageOf(1), fileName: '../x.jpg' }))
};

describe('imageOnShow', () => {
	it('is off when no image folder is set, whatever the database holds', () => {
		const db = openDb(tempDbPath());
		finish(db);
		expect(
			imageOnShow(
				loadDashboard(db, () => now, FORECAST_DAYS),
				null,
				now
			)
		).toEqual({
			state: 'off'
		});
	});
});

describe('metadata the server cannot use', () => {
	for (const [name, breakIt] of Object.entries(brokenMeta)) {
		it(`is not ready, and the download answers 404, when the metadata is ${name}`, async () => {
			const path = tempDbPath();
			const dir = dirname(path);
			const db = openDb(path);
			finish(db);
			writeFileSync(join(dir, imageFileName(slot)), 'jpg');
			breakIt(dir);
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(imageOnShow(dashboard, dir, now)).toEqual({ state: 'not-ready' });
			const locals = {
				db,
				now: () => now,
				forecastDays: FORECAST_DAYS,
				imageDir: dir,
				siteUrl: null
			} satisfies App.Locals;
			await expect(download({ locals } as Parameters<typeof download>[0])).rejects.toMatchObject({
				status: 404
			});
		});
	}
});

describe('/health', () => {
	it('answers the same with a ready image as with none', async () => {
		const path = tempDbPath();
		const dir = dirname(path);
		const db = openDb(path);
		const run = finish(db);
		writeFileSync(join(dir, imageFileName(slot)), 'jpg');
		writeFileSync(join(dir, META_FILE), JSON.stringify(imageOf(run)));
		const answer = async (imageDir: string | null) => {
			const locals = { db, now: () => now, forecastDays: FORECAST_DAYS, imageDir, siteUrl: null };
			const response = await health({ locals } as Parameters<typeof health>[0]);
			return { status: response.status, body: await response.json() };
		};
		expect(
			imageOnShow(
				loadDashboard(db, () => now, FORECAST_DAYS),
				dir,
				now
			).state
		).toBe('ready');
		expect(await answer(dir)).toEqual(await answer(null));
	});
});

describe('imageFileName', () => {
	it('names the file for the slot in Asia/Bangkok time', () => {
		expect(imageFileName(new Date('2026-12-13T11:00:00Z'))).toBe('heat-health-2026-12-13-1800.jpg');
	});
});

describe('readImageMeta', () => {
	it('reads back what the job wrote, and nothing from a folder without an image or with none set', () => {
		const dir = dirname(tempDbPath());
		expect(readImageMeta(dir)).toBeNull();
		writeFileSync(join(dir, META_FILE), JSON.stringify(imageOf(7)));
		expect(readImageMeta(dir)).toEqual(imageOf(7));
	});
});
