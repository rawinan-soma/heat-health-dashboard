import { expect, test, type Page } from '@playwright/test';
import { FETCHED_URL, FULL_URL, REGIONS_URL } from './database.ts';
import { barsOf, pageSections, textOutsideItsColumn } from './page-layout.ts';
import { expectedCounts, expectedCountsApart, legendColour, todayCards } from './scenario.ts';

const countBars = (page: Page) => barsOf(pageSections(page).counts);

async function drawnCounts(page: Page): Promise<string[]> {
	return (await countBars(page)).map(({ label, text }) => `${label} ${text}`);
}

/** The line under the chart, which says how many Provinces have no reading. */
const note = (page: Page) => pageSections(page).counts.getByRole('paragraph');

test('charts how many Provinces are at each level, and how many have no data, on the page and the Dashboard Image', async ({
	page
}) => {
	for (const path of ['/', '/dashboard-image']) {
		await page.goto(FETCHED_URL + path);
		expect(await drawnCounts(page)).toEqual(expectedCounts);
		await expect(note(page)).toHaveText(['ไม่มีข้อมูล 1 จังหวัด']);
	}
});

test('shows 0 for a level without a Province, and no note when every Province has data', async ({
	page
}) => {
	await page.goto(FULL_URL);
	expect(await drawnCounts(page)).toEqual([
		'ปกติ 0',
		'เฝ้าระวัง 0',
		'เตือนภัย 77',
		'อันตราย 0',
		'อันตรายมาก 0'
	]);
	await expect(note(page)).toHaveCount(0);
});

test.describe('with Provinces at every level', () => {
	test.use({ baseURL: REGIONS_URL });

	test('draws five bars from 0 in the colours of the map, whose counts agree with the cards and add up to 77', async ({
		page
	}) => {
		await page.goto('/');
		expect(await drawnCounts(page)).toEqual(expectedCountsApart);
		await expect(note(page)).toHaveText(['ไม่มีข้อมูล 3 จังหวัด']);
		const bars = await countBars(page);
		for (const { level, colour } of bars) expect(colour).toBe(await legendColour(page, level!));
		const perProvince = bars.map(({ text, height }) => height / Number(text));
		for (const ratio of perProvince) expect(ratio / perProvince[0]).toBeCloseTo(1, 1);

		const counts = bars.map(({ text }) => Number(text));
		expect(counts.reduce((sum, n) => sum + n, 3)).toBe(77);
		const { danger, extremeDanger } = await todayCards(page);
		expect([danger, extremeDanger]).toEqual([
			`จังหวัดระดับอันตราย ${counts[3]} จังหวัด`,
			`จังหวัดระดับอันตรายมาก ${counts[4]} จังหวัด`
		]);
	});

	test('gives a screen reader the count of every level, once', async ({ page }) => {
		await page.goto('/');
		const { counts } = pageSections(page);
		const table = counts.getByRole('table', { name: 'จำนวนจังหวัดจำแนกตามระดับความเสี่ยงวันนี้' });
		await expect(table.getByRole('columnheader')).toHaveText(['ระดับ', 'จำนวนจังหวัด']);
		await expect(table.locator('tbody tr')).toHaveText(expectedCountsApart, {
			useInnerText: true
		});
		// The row's name and its cell.
		expect((await counts.ariaSnapshot()).match(/\b22\b/g)).toHaveLength(2);
	});

	for (const width of [320, 360, 761, 768, 900, 1024, 1280, 1440]) {
		test(`keeps every level and count in its own column, at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto('/');
			await page.evaluate(() => document.fonts.ready);
			expect(await textOutsideItsColumn(pageSections(page).counts)).toEqual([]);
		});
	}
});
