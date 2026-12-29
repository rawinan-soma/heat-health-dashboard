import { expect, test, type Page } from '@playwright/test';
import { FETCHED_URL, FULL_URL, NEXT_MORNING_URL, SHORT_DAYS_URL } from './database.ts';
import { dataTimeStamp } from './page-layout.ts';
import {
	expectedForecastCards,
	expectedNational,
	expectedTodayCards,
	todayCards
} from './scenario.ts';

const forecastCards = (page: Page) =>
	page
		.locator('.forecast li')
		.evaluateAll((nodes) =>
			nodes.map((node) => (node as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
		);

test.use({ baseURL: FETCHED_URL });

test('says under the heading which day the values forecast and the hour of the Data Time', async ({
	page
}) => {
	await page.goto('/');
	const stamp = dataTimeStamp(page);
	await expect(stamp).toHaveText(expectedNational.stamp);
	const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
	expect((await stamp.boundingBox())!.y).toBeGreaterThan(heading!.y);
});

test('names today and the day before when the Data Time is from before midnight', async ({
	page
}) => {
	await page.goto(NEXT_MORNING_URL);
	await expect(dataTimeStamp(page)).toHaveText(
		'คาดการณ์สูงสุดวันนี้ 14 ธ.ค. 2569 (ข้อมูล ณ 13 ธ.ค. 06.00 น.)'
	);
});

test('shows today’s highest temperature, National Heat Index with its level, and how many Provinces are at each dangerous level', async ({
	page
}) => {
	await page.goto('/');
	expect(await todayCards(page)).toEqual(expectedTodayCards());
});

test('counts on the cards the Provinces the map colours at that level, 0 included', async ({
	page
}) => {
	for (const url of [FETCHED_URL, SHORT_DAYS_URL, FULL_URL]) {
		await page.goto(url);
		const { extremeDanger, danger } = await todayCards(page);
		const onMap = (level: string) =>
			page.locator(`svg path[data-prov-code][data-level="${level}"]`).count();
		expect(extremeDanger).toBe(`จังหวัดระดับอันตรายมาก ${await onMap('extreme-danger')} จังหวัด`);
		expect(danger).toBe(`จังหวัดระดับอันตราย ${await onMap('danger')} จังหวัด`);
	}
});

test('shows one card for each of the next two days', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /การคาดการณ์ 2 วันข้างหน้า/ })).toBeVisible();
	expect(await forecastCards(page)).toEqual(expectedForecastCards(2));
});

test('every level badge names its level in text', async ({ page }) => {
	await page.goto('/');
	const levelLabel = /^(อันตรายมาก|อันตราย|เตือนภัย|เฝ้าระวัง|ปกติ|ไม่มีข้อมูล)$/;
	const badges = page
		.getByRole('region', { name: 'ภาพรวมทั้งประเทศวันนี้' })
		.or(page.getByRole('region', { name: /^การคาดการณ์/ }))
		.locator('[data-level]');
	await expect(badges).toHaveText([levelLabel, levelLabel, levelLabel]);
});
