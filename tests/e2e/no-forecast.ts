import { expect, type Page } from '@playwright/test';
import { legendColour, WEATHERAPI_SOURCE } from './scenario.ts';

export const FETCH_FAILED_BANNER = 'ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้';

/**
 * The page with no forecast to show: the banner above the heading, 77 grey Provinces, no data on the
 * national and forecast cards, and no data for the lists of dangerous Provinces. `stamp` is the line
 * with the Data Time, or null when the page must have none.
 */
export async function expectNoForecastPage(page: Page, stamp: string | null) {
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

	await expect(page.getByText('ข้อมูลล่าสุด')).toHaveText(stamp === null ? [] : [stamp]);
	await expect(page.locator('[data-card="heat-index"]')).toHaveText(
		'ดัชนีความร้อนสูงสุด — (เฉลี่ยทั้งประเทศ) ไม่มีข้อมูล',
		{ useInnerText: true }
	);
	await expect(page.locator('[data-card="max-temp"]')).toHaveText(
		'อุณหภูมิสูงสุด — (เฉลี่ยทั้งประเทศ) ไม่มีข้อมูล',
		{ useInnerText: true }
	);
	await expect(page.locator('.forecast li .value')).toHaveText(['—', '—']);
	await expect(page.locator('.forecast li').last()).toContainText(WEATHERAPI_SOURCE);
	const lists = page.getByRole('region', { name: 'จังหวัดระดับอันตรายมากและอันตราย' });
	await expect(lists.getByRole('heading', { level: 3 })).toHaveText([
		'อันตรายมาก ไม่มีข้อมูล',
		'อันตราย ไม่มีข้อมูล'
	]);
	await expect(lists.getByRole('button')).toHaveCount(0);
}
