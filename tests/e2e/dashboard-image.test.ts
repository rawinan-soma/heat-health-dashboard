import { expect, test, type Page } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { META_FILE, readImageMeta } from '../../src/lib/server/dashboard-image.ts';
import { axeViolations } from '../gates/measure.ts';
import {
	E2E_IMAGE_DIR,
	E2E_URL,
	EXPIRED_IMAGE_DIR,
	EXPIRED_URL,
	FETCHED_URL,
	GAP_URL,
	IMAGE_DIR,
	IMAGE_FILE_NAME as FILE_NAME,
	SITE_URL,
	STALE_IMAGE_DIR,
	STALE_URL
} from './database.ts';
import { copyImage, runDashboardImage } from './image-job.ts';
import {
	dataTimeStamp,
	layoutBoxes,
	layoutProblems,
	pageSections,
	regionSelect,
	zoomProblems
} from './page-layout.ts';
import { expectedNational, WEATHERAPI_NOTE } from './scenario.ts';

test.use({ baseURL: FETCHED_URL });

const LABEL = 'บันทึกเป็นภาพ (รอบ 06.00 น.)';
const NOT_READY = 'ภาพยังไม่พร้อม';
const PHONE = { width: 360, height: 800 };
const TAP_HINT = 'แตะชื่อจังหวัดเพื่อดูบนแผนที่ แตะอีกครั้งเพื่อเลิกปักหมุด';

/** The pixel width a JPEG's start-of-frame marker records. */
function jpegWidth(jpg: Buffer): number {
	expect(jpg.subarray(0, 2).toString('hex'), 'a JPEG file').toBe('ffd8');
	let at = 2;
	while (at < jpg.length) {
		const marker = jpg[at + 1];
		const length = jpg.readUInt16BE(at + 2);
		if (marker >= 0xc0 && marker <= 0xc3) return jpg.readUInt16BE(at + 7);
		at += 2 + length;
	}
	throw new Error('the JPEG has no start-of-frame marker');
}

test('downloads the Dashboard Image of the 06:00 Fetch Run from the header button', async ({
	page
}) => {
	await page.goto('/');
	const button = page.getByRole('link', { name: LABEL });
	await expect(button).toBeVisible();
	await expect(button).toContainText(LABEL);

	const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
	expect(download.suggestedFilename()).toBe(FILE_NAME);
	const jpg = await readFile(await download.path());
	expect(jpegWidth(jpg)).toBe(1920);
});

test('sends the image as an attachment named for its Scheduled Slot', async ({ request }) => {
	const response = await request.get('/dashboard-image.jpg');
	expect(response.status()).toBe(200);
	expect(response.headers()['content-type']).toBe('image/jpeg');
	expect(response.headers()['content-disposition']).toBe(`attachment; filename="${FILE_NAME}"`);
	expect(jpegWidth(await response.body())).toBe(1920);
});

test('leaves only the image and its metadata in the folder, no file a crashed job left', async () => {
	expect((await readdir(IMAGE_DIR)).sort()).toEqual([FILE_NAME, META_FILE].sort());
});

test('renders the image page in the wide-screen layout with its Data Time, address and source, even on a phone', async ({
	page
}) => {
	await page.setViewportSize(PHONE);
	await page.goto('/dashboard-image');
	expect(layoutProblems(await layoutBoxes(page), 1280)).toEqual([]);
	await expect(page.getByText(SITE_URL)).toBeVisible();
	await expect(page.getByText('ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com')).toBeVisible();
	await expect(page.getByText(WEATHERAPI_NOTE)).toBeVisible();
	await expect(page.getByRole('link', { name: /บันทึกเป็นภาพ/ })).toHaveCount(0);
	await expect(page.getByRole('tooltip')).toHaveCount(0);
	await expect(page.getByText(TAP_HINT), 'nothing can be tapped in an image').toHaveCount(0);
	await expect(page.getByRole('button', { name: 'ดูเพิ่มเติม' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^คำอธิบาย/ })).toHaveCount(0);
	await expect(page.locator('dialog')).toHaveCount(0);
	await expect(regionSelect(page)).toHaveCount(0);
	expect(await zoomProblems(page, null), 'the whole country').toEqual([]);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test('gives the Data Time once, at the top right beside the name and over the address', async ({
	page
}) => {
	await page.goto('/dashboard-image');
	await expect(page.getByText('ข้อมูล ณ')).toHaveCount(1);
	await expect(dataTimeStamp(page)).toHaveText(expectedNational.stamp);
	const heading = (await pageSections(page).heading.boundingBox())!;
	const stamp = (await dataTimeStamp(page).boundingBox())!;
	const address = (await page.getByText(SITE_URL).boundingBox())!;
	expect(stamp.x).toBeGreaterThanOrEqual(heading.x + heading.width);
	expect(stamp.y).toBeLessThan(heading.y + heading.height);
	expect(address.y).toBeGreaterThanOrEqual(stamp.y + stamp.height);
	expect(address.x + address.width, 'the right edge of the page').toBeCloseTo(1280 - 16, 0);
});

test('shows how to pin a Province on the page, which the image leaves out', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByText(TAP_HINT)).toBeVisible();
});

test('keeps only the icon of the button at 360 px, with its full name for a screen reader', async ({
	page
}) => {
	await page.setViewportSize(PHONE);
	await page.goto('/');
	const button = page.getByRole('link', { name: LABEL });
	await expect(button).toBeVisible();
	await expect(button.getByText(LABEL)).toBeHidden();
	const box = await button.boundingBox();
	expect(box!.width, 'an icon-sized button').toBeLessThan(60);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow, 'no sideways scroll').toBe(0);
	expect(await axeViolations(page)).toEqual([]);
});

/** The header button in its not-ready state, and the download that answers 404 meanwhile. */
async function expectNotReady(page: Page) {
	await page.goto('/');
	const button = page.getByRole('button', { name: NOT_READY });
	await expect(button).toBeVisible();
	await expect(button).toBeDisabled();
	await expect(button).toContainText(NOT_READY);
	await expect(page.getByRole('link', { name: /บันทึกเป็นภาพ/ })).toHaveCount(0);
	expect((await page.request.get('/dashboard-image.jpg')).status()).toBe(404);
}

test.describe('after a newer Fetch Run than the image', () => {
	test.use({ baseURL: STALE_URL });

	test('shows the button disabled as not ready, and the download answers 404', async ({ page }) => {
		expect(readImageMeta(STALE_IMAGE_DIR), 'the image of the older run is still there').not.toBe(
			null
		);
		await expectNotReady(page);
	});

	test('keeps only the icon at 360 px, named as not ready for a screen reader', async ({
		page
	}) => {
		await page.setViewportSize(PHONE);
		await page.goto('/');
		const button = page.getByRole('button', { name: NOT_READY });
		await expect(button).toBeVisible();
		await expect(button.getByText(NOT_READY)).toBeHidden();
		const box = await button.boundingBox();
		expect(box!.width, 'an icon-sized button').toBeLessThan(60);
		expect(await axeViolations(page)).toEqual([]);
	});
});

for (const [name, url, dir] of [
	['once every Point has expired', EXPIRED_URL, EXPIRED_IMAGE_DIR],
	['on an empty database', E2E_URL, E2E_IMAGE_DIR]
]) {
	test.describe(name, () => {
		test.use({ baseURL: url });

		test('the job removed the old image and made none, and the button is not ready', async ({
			page
		}) => {
			expect(await readdir(dir)).toEqual([]);
			await expectNotReady(page);
		});
	});
}

test.describe('on a server with no image folder set', () => {
	test.use({ baseURL: GAP_URL });

	test('shows no button at all, and the download answers 404', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(page.getByRole('button', { name: NOT_READY })).toHaveCount(0);
		await expect(page.getByRole('link', { name: /บันทึกเป็นภาพ/ })).toHaveCount(0);
		expect((await page.request.get('/dashboard-image.jpg')).status()).toBe(404);
	});
});

test.describe('a job whose render page cannot open', () => {
	test.skip(
		({ browserName }) => browserName !== 'chromium',
		'the job runs its own Chromium whatever the project, so one project runs it'
	);
	const brokenUrl = `${FETCHED_URL}/dashboard-image/none`;

	test('exits 1 and leaves the old image', async () => {
		const dir = test.info().outputPath('image');
		await copyImage(IMAGE_DIR, dir);
		const job = await runDashboardImage({
			DASHBOARD_IMAGE_URL: brokenUrl,
			DASHBOARD_IMAGE_DIR: dir
		});
		expect(job.status, job.stderr).toBe(1);
		for (const file of [FILE_NAME, META_FILE]) {
			expect(await readFile(join(dir, file))).toEqual(await readFile(join(IMAGE_DIR, file)));
		}
	});

	test('keeps an old image at the instant the first Point on it expires, and removes it 1 ms later', async () => {
		const dir = test.info().outputPath('image');
		await copyImage(IMAGE_DIR, dir);
		const expiresAt = readImageMeta(dir)!.forecastExpiresAt.getTime();
		for (const [now, left] of [
			[expiresAt, [FILE_NAME, META_FILE].sort()],
			[expiresAt + 1, []]
		] as const) {
			const job = await runDashboardImage({
				DASHBOARD_IMAGE_URL: brokenUrl,
				DASHBOARD_IMAGE_DIR: dir,
				FIXED_NOW: new Date(now).toISOString()
			});
			expect(job.status, job.stderr).toBe(1);
			expect((await readdir(dir)).sort()).toEqual(left);
		}
	});
});
