import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { axeViolations } from '../gates/measure.ts';
import { FETCHED_URL, SITE_URL } from './database.ts';
import { layoutBoxes, layoutProblems } from './page-layout.ts';

test.use({ baseURL: FETCHED_URL });

const LABEL = 'บันทึกเป็นภาพ (ข้อมูล 06:00 น.)';
const FILE_NAME = 'heat-health-2026-12-13-0600.jpg';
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

test('renders the image page in the wide-screen layout with its data time and address, even on a phone', async ({
	page
}) => {
	await page.setViewportSize(PHONE);
	await page.goto('/dashboard-image');
	expect(layoutProblems(await layoutBoxes(page), 1280)).toEqual([]);
	await expect(page.getByText('ข้อมูล ณ 13 ธ.ค. 2569 06:00 น.')).toBeVisible();
	await expect(page.getByText(SITE_URL)).toBeVisible();
	await expect(page.getByRole('link', { name: /บันทึกเป็นภาพ/ })).toHaveCount(0);
	await expect(page.getByRole('tooltip')).toHaveCount(0);
	await expect(page.getByText(TAP_HINT), 'nothing can be tapped in an image').toHaveCount(0);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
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
