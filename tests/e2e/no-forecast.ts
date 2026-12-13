import { expect, type Page } from '@playwright/test';
import { legendColour } from './scenario.ts';

export const FETCH_FAILED_BANNER = 'ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้';

/** The page with no forecast to show: the banner above the heading and 77 grey Provinces. */
export async function expectNoForecastPage(page: Page) {
	await page.goto('/');
	const banner = page.getByRole('alert');
	await expect(banner).toHaveText(FETCH_FAILED_BANNER);
	const bannerBox = await banner.boundingBox();
	const headingBox = await page.getByRole('heading', { level: 1 }).boundingBox();
	expect(bannerBox!.y).toBeLessThan(headingBox!.y);

	await expect(page.locator('svg path[data-prov-code]')).toHaveCount(77);
	await expect(page.locator('svg path[data-prov-code]:not([data-level="no-data"])')).toHaveCount(0);
	const grey = await legendColour(page, 'no-data');
	for (const fill of await page
		.locator('svg path[data-prov-code]')
		.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fill))) {
		expect(fill).toBe(grey);
	}
}
