import { expect, type Page } from '@playwright/test';
import { barsOf, dataTimeStamp, everyProvinceButton, pageSections } from './page-layout.ts';
import { legendColour, NO_DATA_TODAY_CARDS, todayCards } from './scenario.ts';

export const FETCH_FAILED_BANNER = 'ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้';

/**
 * The page with no forecast to show: the banner above the heading, 77 grey Provinces, no data on the
 * cards of today and for the Province Ranking, and still the source of the day after tomorrow.
 * `stamp` is the line with the Data Time, or null when the page must have none.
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

	await expect(dataTimeStamp(page)).toHaveText(stamp === null ? [] : [stamp]);
	expect(await todayCards(page)).toEqual(NO_DATA_TODAY_CARDS);
	const { ranking, regions, trend } = pageSections(page);
	await expect(ranking.getByText('ไม่มีข้อมูล', { exact: true })).toBeVisible();
	await expect(ranking.getByRole('table')).toHaveCount(0);
	await expect(everyProvinceButton(page)).toHaveCount(0);
	// A server without a stopped clock names the real day.
	await expect(trend.getByRole('paragraph')).toHaveText(/^\d+ \S+: ที่มา WeatherAPI\.com$/);
	const bars = await barsOf(regions);
	expect(bars.map(({ text, level }) => [text, level])).toEqual(Array(6).fill(['ไม่มีข้อมูล', null]));
}
