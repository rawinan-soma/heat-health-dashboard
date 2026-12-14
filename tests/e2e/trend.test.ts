import { expect, test, type Page } from '@playwright/test';
import { FETCHED_URL, TREND_URL } from './database.ts';
import { expectedTrend, PARTIAL_TREND_DAY } from './scenario.ts';

const trend = (page: Page) => page.getByRole('region', { name: /แนวโน้ม 5 วันที่ผ่านมา/ });

/** Each marker's date and value as the DOM states them, left to right. */
const markers = (page: Page) =>
	trend(page)
		.locator('circle[data-date]')
		.evaluateAll((nodes) =>
			nodes.map((node) => ({
				date: node.getAttribute('data-date'),
				value: node.getAttribute('data-value'),
				level: node.getAttribute('data-level'),
				x: Number(node.getAttribute('cx'))
			}))
		);

test.describe('with history for four of the five days', () => {
	test.use({ baseURL: TREND_URL });

	test('draws one point per day with history, at its value, and none for the missing day', async ({
		page
	}) => {
		await page.goto('/');
		const shown = await markers(page);
		const withHistory = expectedTrend.filter((day) => day.heatIndex !== null);
		expect(shown.map(({ date, value, level }) => ({ date, value, level }))).toEqual(
			withHistory.map((day) => ({ date: day.date, value: day.heatIndex, level: day.level }))
		);
		const xs = shown.map((point) => point.x);
		expect(xs).toEqual([...xs].sort((a, b) => a - b));
	});

	test('keeps the point of a day that 10 Provinces lack history for', async ({ page }) => {
		await page.goto('/');
		const partial = expectedTrend.find((day) => day.date === PARTIAL_TREND_DAY)!;
		await expect(trend(page).locator(`circle[data-date="${PARTIAL_TREND_DAY}"]`)).toHaveAttribute(
			'data-value',
			partial.heatIndex!
		);
	});

	test('breaks the line at the missing day', async ({ page }) => {
		await page.goto('/');
		await expect(trend(page).locator('path.line')).toHaveCount(2);
	});

	test('labels all five days in Thai, with the value or a dash under each', async ({ page }) => {
		await page.goto('/');
		await expect(trend(page).locator('text.day')).toHaveText(expectedTrend.map((d) => d.label));
		await expect(trend(page).locator('text.value')).toHaveText(
			expectedTrend.map((d) => d.heatIndex ?? '—')
		);
	});

	test('gives the same values as a table for screen readers', async ({ page }) => {
		await page.goto('/');
		const rows = trend(page).getByRole('table').locator('tbody tr');
		await expect(rows).toHaveText(
			expectedTrend.map(({ label, heatIndex, level }) =>
				heatIndex
					? `${label}${heatIndex} °C${level === 'danger' ? 'อันตราย' : 'เตือนภัย'}`
					: `${label}ไม่มีข้อมูล—`
			)
		);
	});
});

test.describe('after one fetch', () => {
	test.use({ baseURL: FETCHED_URL });

	test('draws only yesterday, the one day with history', async ({ page }) => {
		await page.goto('/');
		expect((await markers(page)).map((point) => point.date)).toEqual(['2026-12-12']);
		await expect(trend(page).locator('path.line')).toHaveCount(0);
	});
});

test('draws no point on an empty database, and still names the five days', async ({ page }) => {
	await page.goto('/');
	await expect(trend(page).locator('circle[data-date]')).toHaveCount(0);
	await expect(trend(page).locator('text.value')).toHaveText(Array(5).fill('—'));
});
