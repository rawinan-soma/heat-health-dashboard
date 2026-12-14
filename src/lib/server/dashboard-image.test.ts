import { eq } from 'drizzle-orm';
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
import { fetchRun, forecastHour } from './db/schema.ts';
import { forecastExpiry } from './forecast-set.ts';
import { tempDbPath } from './testing/temp-db.ts';
import { GET as download } from '../../routes/dashboard-image.jpg/+server.ts';
import { GET as health } from '../../routes/health/+server.ts';

const FORECAST_DAYS = 2;
// 06:00 Asia/Bangkok on 2026-12-13, which is 23:00 UTC the day before.
const slot = new Date('2026-12-12T23:00:00Z');
const fetchedAt = new Date('2026-12-12T23:01:00Z');
const now = new Date('2026-12-13T05:00:00Z');

/** One forecast hour of Phitsanulok and a Fetch Run that finished at `finishedAt`. */
function finishRun(db: Db, finishedAt: Date, attempt = 1): number {
	db.insert(forecastHour)
		.values({
			pointId: '6501',
			timeEpoch: Math.floor(finishedAt.getTime() / 1000),
			dateBkk: '2026-12-13',
			fetchedAt,
			scheduledSlot: slot,
			tempC: 34,
			humidity: 60,
			heatindexC: 99
		})
		.onConflictDoNothing()
		.run();
	const [{ id }] = db
		.insert(fetchRun)
		.values({ scheduledSlot: slot, attempt, startedAt: finishedAt, finishedAt, status: 'partial' })
		.returning({ id: fetchRun.id })
		.all();
	return id;
}

const imageOf = (fetchRunId: number): DashboardImageMeta => ({
	fetchRunId,
	scheduledSlot: slot,
	forecastExpiresAt: forecastExpiry(fetchedAt),
	fileName: imageFileName(slot)
});

function statusAt(db: Db, meta: DashboardImageMeta | null, at = now) {
	const dashboard = loadDashboard(db, () => at, FORECAST_DAYS);
	return dashboardImageStatus(meta, dashboard.latestFinishedRunId, dashboard.forecastSet, at);
}

describe('dashboardImageStatus', () => {
	it('is ready, with the slot time and file name, while the image shows the latest finished Fetch Run', () => {
		const db = openDb(tempDbPath());
		const run = finishRun(db, fetchedAt);
		expect(statusAt(db, imageOf(run))).toEqual({
			ready: true,
			slotTime: '06:00',
			fileName: 'heat-health-2026-12-13-0600.jpg'
		});
	});

	it('is not ready without an image', () => {
		const db = openDb(tempDbPath());
		finishRun(db, fetchedAt);
		expect(statusAt(db, null)).toEqual({ ready: false });
	});

	it('is not ready once a later Fetch Run has finished', () => {
		const db = openDb(tempDbPath());
		const run = finishRun(db, fetchedAt);
		finishRun(db, new Date(fetchedAt.getTime() + 15 * 60_000), 2);
		expect(statusAt(db, imageOf(run))).toEqual({ ready: false });
	});

	it('stays ready while a later Fetch Run has no status yet', () => {
		const db = openDb(tempDbPath());
		const run = finishRun(db, fetchedAt);
		db.insert(fetchRun)
			.values({
				scheduledSlot: slot,
				attempt: 2,
				startedAt: new Date(fetchedAt.getTime() + 60_000)
			})
			.run();
		expect(statusAt(db, imageOf(run)).ready).toBe(true);
	});

	it('is not ready while no Forecast Set is on show, though the image shows the latest run', () => {
		const db = openDb(tempDbPath());
		const [{ id }] = db
			.insert(fetchRun)
			.values({
				scheduledSlot: slot,
				attempt: 1,
				startedAt: fetchedAt,
				finishedAt: fetchedAt,
				status: 'failed'
			})
			.returning({ id: fetchRun.id })
			.all();
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard).toMatchObject({ latestFinishedRunId: id, forecastSet: null });
		expect(statusAt(db, imageOf(id))).toEqual({ ready: false });
	});

	it('follows the run that finished last, even an older attempt that finished after a newer one', () => {
		const db = openDb(tempDbPath());
		const [{ id: older }] = db
			.insert(fetchRun)
			.values({ scheduledSlot: slot, attempt: 1, startedAt: fetchedAt })
			.returning({ id: fetchRun.id })
			.all();
		const newer = finishRun(db, new Date(fetchedAt.getTime() + 15 * 60_000), 2);
		expect(statusAt(db, imageOf(newer)).ready).toBe(true);

		db.update(fetchRun)
			.set({ status: 'partial', finishedAt: new Date(fetchedAt.getTime() + 20 * 60_000) })
			.where(eq(fetchRun.id, older))
			.run();
		expect(statusAt(db, imageOf(newer))).toEqual({ ready: false });
		expect(statusAt(db, imageOf(older)).ready).toBe(true);
	});
});

describe('the 24-hour edge of the Forecast Set', () => {
	const expiry = forecastExpiry(fetchedAt);

	it('is ready at exactly the expiry of the Forecast Set', () => {
		const db = openDb(tempDbPath());
		const run = finishRun(db, fetchedAt);
		expect(statusAt(db, imageOf(run), expiry).ready).toBe(true);
	});

	it('is not ready 1 ms after it', () => {
		const db = openDb(tempDbPath());
		const run = finishRun(db, fetchedAt);
		expect(statusAt(db, imageOf(run), new Date(expiry.getTime() + 1))).toEqual({ ready: false });
	});
});

/** An image folder whose metadata the server cannot use, beside a good JPG. */
const brokenMeta = {
	'unreadable (a folder in its place)': (dir: string) => mkdirSync(join(dir, META_FILE)),
	'not JSON': (dir: string) => writeFileSync(join(dir, META_FILE), '{"fetchRunId": 1,'),
	'a file name outside the image folder': (dir: string) =>
		writeFileSync(join(dir, META_FILE), JSON.stringify({ ...imageOf(1), fileName: '../x.jpg' }))
};

describe('metadata the server cannot use', () => {
	for (const [name, breakIt] of Object.entries(brokenMeta)) {
		it(`is not ready, and the download answers 404, when the metadata is ${name}`, async () => {
			const path = tempDbPath();
			const dir = dirname(path);
			const db = openDb(path);
			finishRun(db, fetchedAt);
			writeFileSync(join(dir, imageFileName(slot)), 'jpg');
			breakIt(dir);
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(imageOnShow(dashboard, dir, now)).toEqual({ ready: false });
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
		const run = finishRun(db, fetchedAt);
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
			).ready
		).toBe(true);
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
		expect(readImageMeta(null)).toBeNull();
		writeFileSync(join(dir, META_FILE), JSON.stringify(imageOf(7)));
		expect(readImageMeta(dir)).toEqual(imageOf(7));
	});
});
