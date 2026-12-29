import { expect, test } from '@playwright/test';
import { FETCHED_URL, REGIONS_URL } from './database.ts';
import { barsOf, pageSections, textOutsideItsColumn } from './page-layout.ts';
import { expectedRegions, expectedRegionsApart, legendColour, type RegionBar } from './scenario.ts';
import { mapLevelStyle } from '../../src/lib/map-level.ts';

const drawn = (regions: RegionBar[]) =>
	regions.map(({ name, value, level }) => ({
		label: name,
		text: value ?? 'ไม่มีข้อมูล',
		level: value && level
	}));

test('charts the mean of each Region’s Provinces on the page and the Dashboard Image', async ({
	page
}) => {
	for (const path of ['/', '/dashboard-image']) {
		await page.goto(FETCHED_URL + path);
		const bars = await barsOf(pageSections(page).regions);
		expect(bars.map(({ label, text, level }) => ({ label, text, level }))).toEqual(
			drawn(expectedRegions)
		);
	}
});

test.describe('with a different level in each Region', () => {
	test.use({ baseURL: REGIONS_URL });

	test('draws six bars from 0 in the colours of the map, and says no data where too few Provinces have a reading', async ({
		page
	}) => {
		await page.goto('/');
		const bars = await barsOf(pageSections(page).regions);
		expect(bars.map(({ label, text, level }) => ({ label, text, level }))).toEqual(
			drawn(expectedRegionsApart)
		);
		const shown = bars.filter(({ level }) => level);
		for (const { level, colour } of shown) expect(colour).toBe(await legendColour(page, level!));
		const perDegree = shown.map(({ text, height }) => height / Number(text));
		for (const ratio of perDegree) expect(ratio / perDegree[0]).toBeCloseTo(1, 1);
	});

	test('gives a screen reader every Region’s value and level, once', async ({ page }) => {
		await page.goto('/');
		const { regions } = pageSections(page);
		const table = regions.getByRole('table', { name: 'ดัชนีความร้อนสูงสุดเฉลี่ยรายภาควันนี้' });
		await expect(table.getByRole('columnheader')).toHaveText(['ภาค', 'ดัชนีความร้อน', 'ระดับ']);
		await expect(table.locator('tbody tr')).toHaveText(
			expectedRegionsApart.map(({ name, value, level }) =>
				[name, value ? `${value} °C` : '—', mapLevelStyle[level].label].join(' ')
			),
			{ useInnerText: true }
		);
		expect((await regions.ariaSnapshot()).match(/59\.5/g)).toHaveLength(2);
	});

	for (const width of [320, 360, 390, 760, 761, 768, 900, 1024, 1179, 1180, 1280, 1440]) {
		test(`keeps every label and value in its own column, at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto('/');
			await page.evaluate(() => document.fonts.ready);
			expect(await textOutsideItsColumn(pageSections(page).regions)).toEqual([]);
		});
	}
});
