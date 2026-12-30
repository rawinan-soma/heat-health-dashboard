import { expect, test } from '@playwright/test';
import { EXPIRED_URL, FETCHED_URL, REGIONS_URL, SHORT_DAYS_URL } from './database.ts';
import {
	ADVICE_AT_RISK,
	ADVICE_PUBLIC,
	adviceCards,
	adviceCardText,
	boxOf,
	divisionLogo,
	everyProvinceButton,
	EDGE_PROVINCES,
	EMERGENCY_LINES,
	expectedAdvice,
	expectedFooterLines,
	infoButton,
	inside,
	layoutBoxes,
	layoutProblems,
	mapCanvas,
	pageSections,
	sidewaysScroll,
	textLines,
	WIDE_MIN_WIDTH
} from './page-layout.ts';
import { pointInsideProvince } from './province-point.ts';

test.use({ baseURL: FETCHED_URL });

const SHADE_NOTE = 'ดัชนีความร้อนเป็นค่าในที่ร่ม หากอยู่กลางแดดจัดอาจสูงขึ้นได้ถึง 7.5 °C (OSHA)';

const PHONE = { width: 360, height: 800 };
const DESKTOP = { width: 1280, height: 900 };

for (const width of [360, 390, 430, 760, 761, 900, 1024, 1179, 1180, 1280, 1440]) {
	test(`lays the parts out as #114 has them, with no sideways scroll, at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		// A tie and long level names, one short name, and no reading at all.
		for (const url of [REGIONS_URL, SHORT_DAYS_URL, EXPIRED_URL]) {
			await page.goto(url);
			await page.evaluate(() => document.fonts.ready);
			expect(layoutProblems(await layoutBoxes(page), width), url).toEqual([]);
			expect(await sidewaysScroll(page), url).toBe(0);
		}
	});
}

test('does not scroll sideways at 320 px, where the layout is that of a phone', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto(REGIONS_URL);
	await page.evaluate(() => document.fonts.ready);
	expect(layoutProblems(await layoutBoxes(page), 320)).toEqual([]);
	expect(await sidewaysScroll(page)).toBe(0);
});

for (const { width, path } of [
	{ width: 320, path: '/' },
	{ width: 360, path: '/' },
	{ width: 900, path: '/' },
	{ width: 1280, path: '/' },
	{ width: 1280, path: '/dashboard-image' }
]) {
	test(`shows the division's logo left of the title, on ${path} at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(path);
		const logo = divisionLogo(page);
		await expect(logo).toBeVisible();
		expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
		const [image, title] = [(await boxOf(logo))!, (await boxOf(pageSections(page).heading))!];
		expect(image.left).toBeGreaterThanOrEqual(0);
		expect(title.left).toBeGreaterThanOrEqual(image.right);
		expect(title.right).toBeLessThanOrEqual(width);
		expect(title.top).toBeLessThan(image.bottom);
		expect(title.bottom).toBeGreaterThan(image.top);
	});
}

for (const width of [320, 360, 390, 760, 761, 900, 1024, 1179, 1180, 1280, 1440]) {
	test(`keeps the ranking table and its button inside their card, at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await page.evaluate(() => document.fonts.ready);
		const { ranking } = pageSections(page);
		for (const part of [ranking.getByRole('table'), everyProvinceButton(page)])
			expect(inside((await boxOf(part))!, (await boxOf(ranking))!)).toBe(true);
	});
}

for (const width of [320, 360, 390, 761, 900, 1024, 1179, 1180, 1280, 1440]) {
	test(`breaks the trend heading only between its two phrases, at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await page.evaluate(() => document.fonts.ready);
		const { trend } = pageSections(page);
		const heading = trend.getByRole('heading', { level: 2 });
		const info = (await boxOf(infoButton(page, 'แนวโน้มและการคาดการณ์')))!;
		const past = heading.getByText('แนวโน้ม 5 วันที่ผ่านมา', { exact: true });
		const coming = heading.getByText('และการคาดการณ์ 3 วัน', { exact: true });
		for (const phrase of [past, coming]) {
			// An inline element has one client rect per line it is on.
			expect(await phrase.evaluate((node) => node.getClientRects().length)).toBe(1);
			const box = (await boxOf(phrase))!;
			expect(inside(box, (await boxOf(trend))!)).toBe(true);
			expect(box.right).toBeLessThanOrEqual(info.left);
		}
		const [first, second] = [(await boxOf(past))!, (await boxOf(coming))!];
		if (width >= WIDE_MIN_WIDTH) expect(second.top, 'on one line').toBe(first.top);
	});
}

for (const { width, path } of [
	...[360, 375, 480, 761, 900, 1024, 1180, 1280].map((width) => ({ width, path: '/' })),
	{ width: 1280, path: '/dashboard-image' }
]) {
	test(`writes the emergency text on three lines from one left edge, and the shade note under the legend, on ${path} at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(path);
		await page.evaluate(() => document.fonts.ready);
		const { footer, map } = pageSections(page);
		const lines = await textLines(footer.locator('.emergency'));
		expect(lines.map(({ text }) => text)).toEqual(EMERGENCY_LINES);
		for (const { box } of lines) {
			expect(Math.abs(box.left - lines[0].box.left)).toBeLessThan(0.5);
			expect(inside(box, (await boxOf(footer))!)).toBe(true);
		}

		const note = map.getByText(SHADE_NOTE, { exact: true });
		await expect(note).toBeVisible();
		const legend = map.getByRole('list', { name: 'ระดับความเสี่ยง' });
		expect((await boxOf(note))!.top).toBeGreaterThanOrEqual((await boxOf(legend))!.bottom);
	});
}

test.describe('on a 360 px phone', () => {
	test.use({ viewport: PHONE });

	test('shows the advice as one card per level instead of a table', async ({ page }) => {
		await page.goto('/');
		const region = pageSections(page).advice;
		await expect(region.getByRole('table')).toHaveCount(0);
		await expect(adviceCards(page)).toHaveText(expectedAdvice.map(adviceCardText), {
			useInnerText: true
		});
		await expect(region.getByRole('heading', { level: 3 })).toHaveText(
			expectedAdvice.map((row) => row.level)
		);
	});
});

test.describe('on a wide screen', () => {
	test.use({ viewport: DESKTOP });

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
			const cells = rows.nth(index).getByRole('cell');
			await expect(cells).toHaveCount(2);
			await expect(cells.nth(0).getByRole('listitem')).toHaveText(row.public);
			await expect(cells.nth(1).getByRole('listitem')).toHaveText(row.atRisk);
		}
		await expect(adviceCards(page)).toHaveCount(0);
	});
});

for (const viewport of [PHONE, DESKTOP]) {
	test(`the footer has every line and the page has no link but the image download, at ${viewport.width} px`, async ({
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
		await expect(footer.getByText('โทร 1669', { exact: true })).toBeVisible();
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
