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
	slotTime,
	type DashboardImageMeta
} from './dashboard-image.ts';
import { points } from '../reference/index.ts';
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

const HOUR = 60 * 60_000;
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

	it('is not ready while it shows the run of that id in another slot, as after a new database', () => {
		const old = openDb(tempDbPath());
		const oldImage = imageOf(finish(old));
		const db = openDb(tempDbPath());
		const nextSlot = new Date(slot.getTime() + HOUR);
		const run = finishRun(db, { slot: nextSlot, fetchedAt: nextSlot, hours: [] });
		expect(run).toBe(oldImage.fetchRunId);
		expect(statusAt(db, oldImage)).toEqual({ state: 'not-ready' });
		expect(statusAt(db, { ...oldImage, scheduledSlot: nextSlot }).state).toBe('ready');
	});

	it('names the round of its run, though that round had 66 Points and the Data Time is older', () => {
		const db = openDb(tempDbPath());
		const pointIds = points.map((point) => point.dist_code);
		finishRun(db, { slot, fetchedAt, pointIds });
		const nextSlot = new Date(slot.getTime() + HOUR);
		const run = finishRun(db, {
			slot: nextSlot,
			fetchedAt: new Date(fetchedAt.getTime() + HOUR),
			pointIds: pointIds.slice(0, 66)
		});
		expect(loadDashboard(db, () => now, FORECAST_DAYS).dataTime).toEqual(slot);
		const image = { ...imageOf(run), scheduledSlot: nextSlot, fileName: imageFileName(nextSlot) };
		expect(statusAt(db, image)).toEqual({
			state: 'ready',
			slotTime: '07:00',
			fileName: 'heat-health-2026-12-13-0700.jpg'
		});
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

	it('is the last instant at which the download sends the image', async () => {
		const path = tempDbPath();
		const dir = dirname(path);
		const db = openDb(path);
		writeImage(dir, imageOf(finish(db)));
		const response = await download(requestAt(db, dir, expiry));
		expect(response.status).toBe(200);
		expect(response.headers.get('content-disposition')).toBe(
			'attachment; filename="heat-health-2026-12-13-0600.jpg"'
		);
		const late = new Date(expiry.getTime() + 1);
		await expect(download(requestAt(db, dir, late))).rejects.toMatchObject({ status: 404 });
	});
});

/** Writes `meta` and its JPG into an image folder, as the job does. */
function writeImage(dir: string, meta: DashboardImageMeta) {
	writeFileSync(join(dir, meta.fileName), 'jpg');
	writeFileSync(join(dir, META_FILE), JSON.stringify(meta));
}

/** A request at `at` to a server that reads `imageDir`, for the download or the /health route. */
function requestAt(db: Db, imageDir: string | null, at = now) {
	const locals = { db, now: () => at, forecastDays: FORECAST_DAYS, imageDir, siteUrl: null };
	return { locals } as Parameters<typeof download>[0] & Parameters<typeof health>[0];
}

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
		it(`is not ready, the download answers 404 and /health does not change, when the metadata is ${name}`, async () => {
			const path = tempDbPath();
			const dir = dirname(path);
			const db = openDb(path);
			finish(db);
			writeFileSync(join(dir, imageFileName(slot)), 'jpg');
			breakIt(dir);
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(imageOnShow(dashboard, dir, now)).toEqual({ state: 'not-ready' });
			await expect(download(requestAt(db, dir))).rejects.toMatchObject({ status: 404 });
			expect(await healthAnswer(db, dir)).toEqual(await healthAnswer(db, null));
		});
	}
});

/** What /health answers on a server that reads `imageDir`. */
async function healthAnswer(db: Db, imageDir: string | null) {
	const response = await health(requestAt(db, imageDir));
	return { status: response.status, body: await response.json() };
}

describe('/health', () => {
	it('answers the same with a ready image as with none', async () => {
		const path = tempDbPath();
		const dir = dirname(path);
		const db = openDb(path);
		writeImage(dir, imageOf(finish(db)));
		expect(
			imageOnShow(
				loadDashboard(db, () => now, FORECAST_DAYS),
				dir,
				now
			).state
		).toBe('ready');
		expect(await healthAnswer(db, dir)).toEqual(await healthAnswer(db, null));
	});
});

describe('imageFileName', () => {
	it('names the file for the slot in Asia/Bangkok time', () => {
		expect(imageFileName(new Date('2026-12-13T11:00:00Z'))).toBe('heat-health-2026-12-13-1800.jpg');
	});

	it('gives each of 25 hours in a row its own file, and 24 in a row their own time', () => {
		// From 12:00 Asia/Bangkok on 2026-12-13 to 12:00 the next day.
		const slots = Array.from(
			{ length: 25 },
			(_, i) => new Date(Date.parse('2026-12-13T05:00:00Z') + i * HOUR)
		);
		expect(new Set(slots.map(imageFileName)).size).toBe(25);
		expect(new Set(slots.slice(0, 24).map(slotTime)).size).toBe(24);
		expect(slots.slice(11, 14).map((slot) => [slotTime(slot), imageFileName(slot)])).toEqual([
			['23:00', 'heat-health-2026-12-13-2300.jpg'],
			['00:00', 'heat-health-2026-12-14-0000.jpg'],
			['01:00', 'heat-health-2026-12-14-0100.jpg']
		]);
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
