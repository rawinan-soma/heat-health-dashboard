import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ForecastSet } from './forecast-set.ts';

/**
 * What the `dashboard-image` job records beside the JPG it writes: the Fetch Run the image shows,
 * read from the render page itself, and the Forecast Set that page showed.
 */
export type DashboardImageMeta = {
	fetchRunId: number;
	scheduledSlot: Date;
	forecastExpiresAt: Date;
	/** The JPG's name in the image folder, also the name a download saves it under. */
	fileName: string;
};

/** The button's state: a ready image names its slot's time, HH:MM, and its file. */
export type DashboardImageStatus =
	{ ready: true; slotTime: string; fileName: string } | { ready: false };

/** The metadata file the job renames into place last, so a reader never sees a half-made image. */
export const META_FILE = 'dashboard-image.json';

/**
 * A Dashboard Image is ready while it shows the latest Fetch Run with a status and the Forecast
 * Set on show has not expired.
 */
export function dashboardImageStatus(
	meta: DashboardImageMeta | null,
	latestFinishedRunId: number | null,
	forecastSet: ForecastSet | null,
	now: Date
): DashboardImageStatus {
	if (
		meta === null ||
		forecastSet === null ||
		meta.fetchRunId !== latestFinishedRunId ||
		now.getTime() > forecastSet.expiresAt.getTime()
	) {
		return { ready: false };
	}
	return { ready: true, slotTime: slotTime(meta.scheduledSlot), fileName: meta.fileName };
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

/** The image folder from DASHBOARD_IMAGE_DIR; unset, the site has no Dashboard Image. */
export function imageDirFromEnv(env: Record<string, string | undefined> = process.env) {
	return env.DASHBOARD_IMAGE_DIR || null;
}

/** The metadata the job last wrote in `dir`, or null when there is none. */
export function readImageMeta(dir: string | null): DashboardImageMeta | null {
	if (dir === null) return null;
	let text: string;
	try {
		text = readFileSync(join(dir, META_FILE), 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
	const raw = JSON.parse(text) as Record<keyof DashboardImageMeta, string | number>;
	return {
		fetchRunId: Number(raw.fetchRunId),
		scheduledSlot: new Date(raw.scheduledSlot),
		forecastExpiresAt: new Date(raw.forecastExpiresAt),
		fileName: String(raw.fileName)
	};
}
