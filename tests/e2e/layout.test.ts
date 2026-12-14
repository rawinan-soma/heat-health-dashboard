import { expect, test } from '@playwright/test';
import { FETCHED_URL } from './database.ts';
import {
	ADVICE_AT_RISK,
	ADVICE_PUBLIC,
	adviceCardText,
	boxOf,
	EDGE_PROVINCES,
	expectedAdvice,
	expectedFooterLines,
	inside,
	layoutBoxes,
	layoutProblems,
	pageSections
} from './page-layout.ts';
import { pointInsideProvince } from './province-point.ts';

test.use({ baseURL: FETCHED_URL });

const PHONE = { width: 360, height: 800 };
const DESKTOP = { width: 1280, height: 900 };

test.describe('on a 360 px phone', () => {
	test.use({ viewport: PHONE });

	test('stacks the parts in one column in the order of #14, with the legend under the map', async ({
		page
	}) => {
		await page.goto('/');
		expect(layoutProblems(await layoutBoxes(page), PHONE.width)).toEqual([]);
	});

	test('does not scroll sideways', async ({ page }) => {
		await page.goto('/');
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBe(0);
	});

	test('shows the advice as one card per level instead of a table', async ({ page }) => {
		await page.goto('/');
		const region = pageSections(page).advice;
		await expect(region.getByRole('table')).toHaveCount(0);
		await expect(region.getByRole('listitem')).toHaveText(expectedAdvice.map(adviceCardText), {
			useInnerText: true
		});
		await expect(region.getByRole('heading', { level: 3 })).toHaveText(
			expectedAdvice.map((row) => row.level)
		);
	});
});

test.describe('on a wide screen', () => {
	test.use({ viewport: DESKTOP });

	test('lays the parts out on the four-column grid of #14', async ({ page }) => {
		await page.goto('/');
		expect(layoutProblems(await layoutBoxes(page), DESKTOP.width)).toEqual([]);
	});

	test('shows the advice as a table with one row per level, lowest first', async ({ page }) => {
		await page.goto('/');
		const region = pageSections(page).advice;
		const table = region.getByRole('table');
		await expect(table.getByRole('columnheader')).toHaveText([
			'ระดับ',
			ADVICE_PUBLIC,
			ADVICE_AT_RISK
		]);
		const rows = table.locator('tbody tr');
		await expect(rows).toHaveCount(expectedAdvice.length);
		for (const [index, row] of expectedAdvice.entries()) {
			await expect(rows.nth(index).getByRole('rowheader')).toHaveText(row.level);
			await expect(rows.nth(index).getByRole('cell')).toHaveText([row.public, row.atRisk]);
		}
		await expect(region.getByRole('listitem')).toHaveCount(0);
	});
});

for (const viewport of [PHONE, DESKTOP]) {
	test(`the footer has every line of #14 and the page has no link, at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await page.goto('/');
		const footer = pageSections(page).footer;
		await expect(footer.locator('p')).toHaveText(expectedFooterLines);
		await expect(page.getByText('แหล่งข้อมูลอุตุนิยมวิทยา')).toHaveCount(0);
		await expect(page.getByRole('link')).toHaveCount(0);
		await expect(page.locator('body a, body [href]')).toHaveCount(0);
		await expect(page.getByRole('button', { name: /1669/ })).toHaveCount(0);
		await expect(footer.getByText('กรณีฉุกเฉิน โทร 1669')).toBeVisible();
	});

	test(`a tooltip at the map's edges stays inside the map, at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await page.goto('/');
		const canvas = pageSections(page).map.locator('.canvas');
		for (const provCode of EDGE_PROVINCES) {
			const point = await pointInsideProvince(page, provCode);
			expect(point, `a point inside province ${provCode}`).not.toBeNull();
			await page.mouse.click(point!.x, point!.y);
			const tooltip = page.getByRole('tooltip');
			await expect(tooltip).toBeVisible();
			expect(inside((await boxOf(tooltip))!, (await boxOf(canvas))!), provCode).toBe(true);
			await page.keyboard.press('Escape');
		}
	});
}
