import { eq } from 'drizzle-orm';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDashboard } from './dashboard.ts';
import {
	dashboardImageStatus,
	imageFileName,
	META_FILE,
	readImageMeta,
	type DashboardImageMeta
} from './dashboard-image.ts';
import { openDb, type Db } from './db/client.ts';
import { fetchRun, forecastHour } from './db/schema.ts';
import { forecastExpiry } from './forecast-set.ts';
import { tempDbPath } from './testing/temp-db.ts';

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

describe('imageFileName', () => {
	it('names the file for the slot in Asia/Bangkok time', () => {
		expect(imageFileName(new Date('2026-12-13T11:00:00Z'))).toBe('heat-health-2026-12-13-1800.jpg');
	});
});

describe('readImageMeta', () => {
	it('reads back what the job wrote, and nothing from a folder without an image', () => {
		const dir = dirname(tempDbPath());
		expect(readImageMeta(dir)).toBeNull();
		expect(readImageMeta(null)).toBeNull();
		writeFileSync(join(dir, META_FILE), JSON.stringify(imageOf(7)));
		expect(readImageMeta(dir)).toEqual(imageOf(7));
	});
});
