import { chromium } from '@playwright/test';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
	imageFileName,
	META_FILE,
	type DashboardImageMeta
} from '../lib/server/dashboard-image.ts';

/**
 * The `dashboard-image` job (ADR 0005): photographs the render page at the wide-screen width and
 * writes the JPG and its metadata into the folder web serves it from. It needs Playwright, so it
 * lives outside src/lib, which the app image ships. The job's own image takes src/jobs and src/lib
 * and installs only @playwright/test, so the job may import from src/lib anything that needs no
 * other npm package.
 */
const pageUrl = required('DASHBOARD_IMAGE_URL');
const dir = required('DASHBOARD_IMAGE_DIR');

const browser = await chromium.launch();
try {
	const page = await browser.newPage({
		viewport: { width: 1280, height: 800 },
		deviceScaleFactor: 1.5
	});
	const response = await page.goto(pageUrl, { waitUntil: 'load' });
	if (!response?.ok()) throw new Error(`the render page answered ${response?.status()}`);
	await page.evaluate(async () => {
		await Promise.all([
			document.fonts.load('400 16px Kanit', 'ก'),
			document.fonts.load('600 16px Kanit', 'ก')
		]);
		await document.fonts.ready;
	});
	await page.locator('[data-prov-code]').first().waitFor();
	const shown = await page
		.locator('[data-dashboard-image]')
		.evaluate((imprint: HTMLElement) => ({ ...imprint.dataset }));
	if (!shown.scheduledSlot || !shown.forecastExpiresAt || !shown.fetchRunId) {
		console.log('dashboard-image: the page shows no Forecast Set, so no image');
	} else {
		const jpg = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 85 });
		const scheduledSlot = new Date(shown.scheduledSlot);
		const meta: DashboardImageMeta = {
			fetchRunId: Number(shown.fetchRunId),
			scheduledSlot,
			forecastExpiresAt: new Date(shown.forecastExpiresAt),
			fileName: imageFileName(scheduledSlot)
		};
		await publish(jpg, meta);
		console.log(`dashboard-image: ${meta.fileName} of Fetch Run ${meta.fetchRunId}`);
	}
} finally {
	await browser.close();
}

/**
 * Renames each file into place, the metadata last, so web never reads a half-written file or
 * metadata naming a JPG not yet there. Then removes the images the metadata no longer names.
 */
async function publish(jpg: Buffer, meta: DashboardImageMeta) {
	await mkdir(dir, { recursive: true });
	await replace(meta.fileName, jpg);
	await replace(META_FILE, JSON.stringify(meta));
	for (const name of await readdir(dir)) {
		if (name.endsWith('.jpg') && name !== meta.fileName) await rm(join(dir, name));
	}
}

async function replace(name: string, data: string | Buffer) {
	const temporary = join(dir, `.${name}.tmp`);
	await writeFile(temporary, data);
	await rename(temporary, join(dir, name));
}

function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not set`);
	return value;
}
