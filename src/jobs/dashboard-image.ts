import { chromium } from '@playwright/test';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clockFromEnv } from '../lib/server/clock.ts';
import {
	imageFileName,
	META_FILE,
	readImageMeta,
	temporaryName,
	type DashboardImageMeta
} from '../lib/server/dashboard-image.ts';

/**
 * The `dashboard-image` job (ADR 0005): photographs the render page at the wide-screen width and
 * writes the JPG and its metadata into the folder web serves it from. It needs Playwright, so it
 * lives outside src/lib, which the app image ships. The job's own image takes src/jobs and src/lib
 * and installs only @playwright/test, so the job may import from src/lib anything that needs no
 * other npm package.
 *
 * The image holds forecast values, so the 24-hour rule of the Current Forecast applies to it (#48,
 * story 20). Every run first removes an image on which a value has expired, even a run that then
 * fails; a page that shows no forecast value removes the image; a render that fails exits 1 and
 * leaves an image that has not expired, which no longer shows the latest Fetch Run and so is not
 * ready. Two runs must not overlap: each removes files the other is writing.
 */
const pageUrl = required('DASHBOARD_IMAGE_URL');
const dir = required('DASHBOARD_IMAGE_DIR');
const now = clockFromEnv().now();

if (!hasUnexpiredImage()) await prune([]);
const image = await render();
if (image) {
	await publish(image.jpg, image.meta);
	console.log(`dashboard-image: ${image.meta.fileName} of Fetch Run ${image.meta.fetchRunId}`);
} else {
	await prune([]);
	// CI's image job looks for these words.
	console.log('dashboard-image: the page shows no Forecast Set, so no image');
}

function hasUnexpiredImage(): boolean {
	try {
		const meta = readImageMeta(dir);
		return meta !== null && now.getTime() <= meta.forecastExpiresAt.getTime();
	} catch {
		return false;
	}
}

/** The render page's picture and what it shows, or null when it shows no forecast value. */
async function render(): Promise<{ jpg: Buffer; meta: DashboardImageMeta } | null> {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 800 },
			deviceScaleFactor: 1.5
		});
		const response = await page.goto(pageUrl, { waitUntil: 'load' });
		if (!response?.ok()) throw new Error(`the render page answered ${response?.status()}`);
		const shown = await page
			.locator('[data-dashboard-image]')
			.evaluate((imprint: HTMLElement) => ({ ...imprint.dataset }));
		if (!shown.scheduledSlot || !shown.forecastExpiresAt || !shown.fetchRunId) return null;
		await page.evaluate(async () => {
			await Promise.all([
				document.fonts.load('400 16px Kanit', 'ก'),
				document.fonts.load('600 16px Kanit', 'ก')
			]);
			await document.fonts.ready;
		});
		await page.locator('[data-prov-code]').first().waitFor();
		const jpg = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 85 });
		const scheduledSlot = new Date(shown.scheduledSlot);
		return {
			jpg,
			meta: {
				fetchRunId: Number(shown.fetchRunId),
				scheduledSlot,
				forecastExpiresAt: new Date(shown.forecastExpiresAt),
				fileName: imageFileName(scheduledSlot)
			}
		};
	} finally {
		await browser.close();
	}
}

/**
 * Renames each file into place, the metadata last, so web never reads a half-written file or
 * metadata naming a JPG not yet there. Then removes what the metadata no longer names.
 */
async function publish(jpg: Buffer, meta: DashboardImageMeta) {
	await mkdir(dir, { recursive: true });
	await replace(meta.fileName, jpg);
	await replace(META_FILE, JSON.stringify(meta));
	await prune([META_FILE, meta.fileName]);
}

async function replace(name: string, data: string | Buffer) {
	const temporary = join(dir, temporaryName(name));
	await writeFile(temporary, data);
	await rename(temporary, join(dir, name));
}

/**
 * Removes every file the job writes but `keep`, the `.tmp` files a crash between write and rename
 * leaves included. The metadata goes first, so web never reads metadata naming a removed JPG.
 */
async function prune(keep: string[]) {
	let names: string[];
	try {
		names = await readdir(dir);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
		throw error;
	}
	const written = names.filter(
		(name) =>
			!keep.includes(name) && (name === META_FILE || name.endsWith('.jpg') || name.endsWith('.tmp'))
	);
	if (written.includes(META_FILE)) await rm(join(dir, META_FILE), { force: true });
	for (const name of written.filter((name) => name !== META_FILE)) {
		await rm(join(dir, name), { force: true });
	}
}

function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not set`);
	return value;
}
