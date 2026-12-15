import { expect, test, type Page } from '@playwright/test';
import { FETCHED_URL, THREE_DAYS_URL } from './database.ts';
import { expectedForecastCards, expectedNational, expectedTodayCards } from './scenario.ts';

/** The global setup fetches with the default two forecast days. */
const FETCHED_DAYS = 2;

const forecastCards = (page: Page) =>
	page
		.locator('.forecast li')
		.evaluateAll((nodes) =>
			nodes.map((node) => (node as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
		);

test.describe('with the default two forecast days', () => {
	test.use({ baseURL: FETCHED_URL });

	test('shows the data time under the heading', async ({ page }) => {
		await page.goto('/');
		const stamp = page.getByText('ข้อมูลล่าสุด:');
		await expect(stamp).toHaveText(`ข้อมูลล่าสุด: ${expectedNational.fetchedAt}`);
		const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
		expect((await stamp.boundingBox())!.y).toBeGreaterThan(heading!.y);
	});

	test('shows today’s national highest temperature and National Heat Index with its level', async ({
		page
	}) => {
		await page.goto('/');
		const expected = expectedTodayCards();
		await expect(page.locator('[data-card="max-temp"]')).toHaveText(expected.maxTemp, {
			useInnerText: true
		});
		await expect(page.locator('[data-card="heat-index"]')).toHaveText(expected.heatIndex, {
			useInnerText: true
		});
	});

	test('shows one card for each of the next two days', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { name: /การคาดการณ์ 2 วันข้างหน้า/ })).toBeVisible();
		expect(await forecastCards(page)).toEqual(expectedForecastCards(2, FETCHED_DAYS));
	});
});

test.describe('with FORECAST_DAYS=3 on a set fetched for two', () => {
	test.use({ baseURL: THREE_DAYS_URL });

	test('shows three cards, the day the set lacks as no data', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { name: /การคาดการณ์ 3 วันข้างหน้า/ })).toBeVisible();
		expect(await forecastCards(page)).toEqual(expectedForecastCards(3, FETCHED_DAYS));
	});

	test('every level badge names its level in text', async ({ page }) => {
		await page.goto('/');
		const levelLabel = /^(อันตรายมาก|อันตราย|เตือนภัย|เฝ้าระวัง|ปกติ|ไม่มีข้อมูล)$/;
		const badges = page
			.getByRole('region', { name: 'ภาพรวมทั้งประเทศวันนี้' })
			.or(page.getByRole('region', { name: /^การคาดการณ์/ }))
			.getByText(levelLabel);
		await expect(badges).toHaveCount(4);
	});
});
