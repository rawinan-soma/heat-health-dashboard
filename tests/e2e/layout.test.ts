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
	mapCanvas,
	pageSections
} from './page-layout.ts';
import { pointInsideProvince } from './province-point.ts';

test.use({ baseURL: FETCHED_URL });

const PHONE = { width: 360, height: 800 };
const WIDE_PHONE = { width: 430, height: 932 };
const TABLET = { width: 900, height: 1000 };
const DESKTOP = { width: 1280, height: 900 };

for (const viewport of [PHONE, WIDE_PHONE]) {
	test(`stacks the parts in one column in the order of #14 with the legend under the map, at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await page.goto('/');
		expect(layoutProblems(await layoutBoxes(page), viewport.width)).toEqual([]);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, 'no sideways scroll').toBe(0);
	});
}

test('puts the cards on top and the map beside the forecast and the trend, at 900 px', async ({
	page
}) => {
	await page.setViewportSize(TABLET);
	await page.goto('/');
	expect(layoutProblems(await layoutBoxes(page), TABLET.width)).toEqual([]);
});

for (const width of [320, 360, 1024, 1280, 1440]) {
	test(`breaks the trend heading only between its two phrases, at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await page.evaluate(() => document.fonts.ready);
		const heading = pageSections(page).trend.getByRole('heading', { level: 2 });
		const past = heading.getByText('แนวโน้ม 5 วันที่ผ่านมา', { exact: true });
		const coming = heading.getByText('และการคาดการณ์ 3 วัน', { exact: true });
		for (const phrase of [past, coming]) {
			// An inline element has one client rect per line it is on.
			expect(await phrase.evaluate((node) => node.getClientRects().length)).toBe(1);
			expect(inside((await boxOf(phrase))!, (await boxOf(heading))!)).toBe(true);
		}
		expect((await boxOf(coming))!.top).toBeGreaterThan((await boxOf(past))!.top);
	});
}

test.describe('on a 360 px phone', () => {
	test.use({ viewport: PHONE });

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
	test(`the footer has every line of #14 and the page has no link but the image download, at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await page.goto('/');
		const footer = pageSections(page).footer;
		await expect(footer.locator('p')).toHaveText(expectedFooterLines);
		await expect(page.getByText('แหล่งข้อมูลอุตุนิยมวิทยา')).toHaveCount(0);
		// #48 adds one link, the Dashboard Image download in the header.
		const links = page.locator('body a, body [href]');
		await expect(links).toHaveCount(1);
		await expect(links).toHaveAttribute('href', /dashboard-image\.jpg$/);
		await expect(footer.getByRole('link')).toHaveCount(0);
		await expect(page.getByRole('button', { name: /1669/ })).toHaveCount(0);
		await expect(footer.getByText('กรณีฉุกเฉิน โทร 1669')).toBeVisible();
	});

	test(`a tooltip at the map's edges stays inside the map, at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await page.goto('/');
		const canvas = mapCanvas(page);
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
