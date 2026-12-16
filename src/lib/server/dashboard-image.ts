import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Dashboard } from './dashboard.ts';

/**
 * What the `dashboard-image` job records beside the JPG it writes, read from the render page itself:
 * the Fetch Run the image shows and when the first forecast value on it expires.
 */
export type DashboardImageMeta = {
	fetchRunId: number;
	/** That Fetch Run's slot. */
	scheduledSlot: Date;
	/** The image may be shown until then, and the job's next run after it removes the image. */
	forecastExpiresAt: Date;
	/** The JPG's name in the image folder, also the name a download saves it under. */
	fileName: string;
};

/**
 * The button's state. A ready image names its slot's time, HH:MM, and its file. The time is the round's,
 * which is later than the Data Time when the round fetched fewer than 67 Points. A server with no
 * image folder set makes no Dashboard Image at all, so its state is `off`.
 */
export type DashboardImageStatus =
	| { state: 'ready'; slotTime: string; fileName: string }
	| { state: 'not-ready' }
	| { state: 'off' };

/** The metadata file the job renames into place last, so a reader never sees a half-made image. */
export const META_FILE = 'dashboard-image.json';

/** Where the job writes a file before renaming it into place; a crash in between leaves it behind. */
export function temporaryName(name: string): string {
	return `.${name}.tmp`;
}

/**
 * A Dashboard Image is ready while it shows the latest Fetch Run with a status and no forecast value
 * on it has expired. The slot must match too: ids repeat in a new or restored database, while the
 * image folder keeps the image of the old one. The page's own first expiry does not serve here: it
 * moves to the next Point once one has expired.
 */
export function dashboardImageStatus(
	meta: DashboardImageMeta | null,
	latestRun: Dashboard['latestRun'],
	now: Date
): Exclude<DashboardImageStatus, { state: 'off' }> {
	if (
		meta === null ||
		meta.fetchRunId !== latestRun?.id ||
		meta.scheduledSlot.getTime() !== latestRun.scheduledSlot.getTime() ||
		now > meta.forecastExpiresAt
	) {
		return { state: 'not-ready' };
	}
	return { state: 'ready', slotTime: slotTime(meta.scheduledSlot), fileName: meta.fileName };
}

const slotClock = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Bangkok',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

function slotParts(slot: Date) {
	return Object.fromEntries(slotClock.formatToParts(slot).map((part) => [part.type, part.value]));
}

/** A Scheduled Slot's Asia/Bangkok time, "06:00". */
export function slotTime(slot: Date): string {
	const { hour, minute } = slotParts(slot);
	return `${hour}:${minute}`;
}

/** The download name of a slot's image in Asia/Bangkok time: heat-health-2026-12-13-0600.jpg. */
export function imageFileName(slot: Date): string {
	const { year, month, day, hour, minute } = slotParts(slot);
	return `heat-health-${year}-${month}-${day}-${hour}${minute}.jpg`;
}

/**
 * The Dashboard Image's state for the page and the download route, from the image folder and the
 * Dashboard they serve. Metadata the server cannot read or parse makes the image not ready, so a
 * broken image never takes the page down with it (#48, story 22).
 */
export function imageOnShow(
	dashboard: Pick<Dashboard, 'latestRun'>,
	dir: string | null,
	now: Date
): DashboardImageStatus {
	if (dir === null) return { state: 'off' };
	let meta: DashboardImageMeta | null;
	try {
		meta = readImageMeta(dir);
	} catch (error) {
		console.error(`dashboard-image: cannot read ${META_FILE}: ${error}`);
		meta = null;
	}
	return dashboardImageStatus(meta, dashboard.latestRun, now);
}

const FILE_NAME = /^heat-health-\d{4}-\d{2}-\d{2}-\d{4}\.jpg$/;

/**
 * The metadata the job last wrote in `dir`, or null when there is none. Throws when the file
 * cannot be read or does not hold metadata, a file name the job writes included, so the download
 * route never joins another path.
 */
export function readImageMeta(dir: string): DashboardImageMeta | null {
	let text: string;
	try {
		text = readFileSync(join(dir, META_FILE), 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
	const raw = JSON.parse(text) as Partial<Record<keyof DashboardImageMeta, unknown>>;
	const meta = {
		fetchRunId: raw.fetchRunId,
		scheduledSlot: new Date(String(raw.scheduledSlot)),
		forecastExpiresAt: new Date(String(raw.forecastExpiresAt)),
		fileName: raw.fileName
	};
	if (
		!Number.isInteger(meta.fetchRunId) ||
		Number.isNaN(meta.scheduledSlot.getTime()) ||
		Number.isNaN(meta.forecastExpiresAt.getTime()) ||
		typeof meta.fileName !== 'string' ||
		!FILE_NAME.test(meta.fileName)
	) {
		throw new Error(`${META_FILE} does not hold Dashboard Image metadata`);
	}
	return meta as DashboardImageMeta;
}
