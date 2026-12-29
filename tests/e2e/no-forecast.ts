import { expect, type Page } from '@playwright/test';
import { barsOf, dataTimeStamp, pageSections } from './page-layout.ts';
import { legendColour, NO_DATA_TODAY_CARDS, todayCards, WEATHERAPI_SOURCE } from './scenario.ts';

export const FETCH_FAILED_BANNER = 'ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้';

/**
 * The page with no forecast to show: the banner above the heading, 77 grey Provinces, no data on the
 * national and forecast cards, and no data for the Province Ranking. `stamp` is the line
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

	await expect(dataTimeStamp(page)).toHaveText(stamp === null ? [] : [stamp]);
	expect(await todayCards(page)).toEqual(NO_DATA_TODAY_CARDS);
	await expect(page.locator('.forecast li .value')).toHaveText(['—', '—']);
	await expect(page.locator('.forecast li').last()).toContainText(WEATHERAPI_SOURCE);
	const { ranking, regions, counts } = pageSections(page);
	await expect(ranking.getByText('ไม่มีข้อมูล', { exact: true })).toBeVisible();
	await expect(ranking.getByRole('table')).toHaveCount(0);
	await expect(ranking.getByRole('button')).toHaveCount(0);
	const bars = await barsOf(regions);
	expect(bars.map(({ text, level }) => [text, level])).toEqual(Array(6).fill(['ไม่มีข้อมูล', null]));
	await expect(counts.getByRole('paragraph')).toHaveText(['ไม่มีข้อมูล']);
	await expect(counts.locator('.chart')).toHaveCount(0);
	await expect(counts.getByRole('table')).toHaveCount(0);
}
