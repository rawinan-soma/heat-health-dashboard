import { expect, test, type Page } from '@playwright/test';
import { mapLevelStyle } from '../../src/lib/map-level.ts';
import {
	FETCHED_URL,
	FULL_URL,
	NEXT_MORNING_URL,
	REGIONS_URL,
	SHORT_DAYS_URL
} from './database.ts';
import { boxOf, dataTimeStamp, inside, textLines } from './page-layout.ts';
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

test('keeps the save button beside the longer line after midnight, at 1280 px', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto('/');
	await page.evaluate(() => document.fonts.ready);
	await dataTimeStamp(page).evaluate((node) => {
		node.lastChild!.textContent = 'คาดการณ์สูงสุดวันนี้ 14 ธ.ค. 2569 (ข้อมูล ณ 13 ธ.ค. 23.00 น.)';
	});
	const stamp = (await boxOf(dataTimeStamp(page)))!;
	const title = (await boxOf(page.getByRole('heading', { level: 1 })))!;
	const button = (await boxOf(page.getByRole('link', { name: /^บันทึกเป็นภาพ/ })))!;
	expect(stamp.left).toBeGreaterThanOrEqual(title.right);
	expect(button.left).toBeGreaterThanOrEqual(stamp.right);
	expect(button.top).toBeLessThan(stamp.bottom);
});

test('colours the hottest card and the level cards by their levels', async ({ page }) => {
	const colours = (card: string) =>
		page.locator(`[data-card="${card}"]`).evaluate((node) => {
			const { backgroundColor, borderColor } = getComputedStyle(node);
			const hex = (colour: string) => {
				const [r, g, b] = colour.match(/\d+/g)!.map(Number);
				return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
			};
			return { tint: hex(backgroundColor), color: hex(borderColor) };
		});
	for (const { url, levels } of [
		{ url: FETCHED_URL, levels: ['extreme-danger', 'extreme-danger', 'danger'] },
		{ url: FULL_URL, levels: ['warning', 'danger', 'warning'] }
	] as const) {
		await page.goto(url);
		for (const [i, card] of ['hottest', 'first-level', 'second-level'].entries()) {
			const { tint, color } = mapLevelStyle[levels[i]];
			expect(await colours(card), card).toEqual({ tint, color });
		}
	}
});

test('shows the averages, the hottest Province and the two highest Risk Levels, on the page and the Dashboard Image', async ({
	page
}) => {
	for (const path of ['/', '/dashboard-image']) {
		await page.goto(path);
		expect(await todayCards(page)).toEqual(expectedTodayCards());
	}
});

test('counts on the level cards the Provinces the map colours at those levels, 0 included', async ({
	page
}) => {
	for (const { url, levels } of [
		{ url: FETCHED_URL, levels: ['extreme-danger', 'danger'] },
		{ url: SHORT_DAYS_URL, levels: ['danger', 'warning'] },
		{ url: FULL_URL, levels: ['danger', 'warning'] }
	] as const) {
		await page.goto(url);
		const [first, second] = await Promise.all(
			levels.map(async (level) => {
				const onMap = page.locator(`svg path[data-prov-code][data-level="${level}"]`);
				return `ระดับ${mapLevelStyle[level].label} ${await onMap.count()} จังหวัด`;
			})
		);
		expect(await todayCards(page)).toMatchObject({ firstLevel: first, secondLevel: second });
	}
});

test('says how many other Provinces are as hot as the one named', async ({ page }) => {
	await page.goto(FULL_URL);
	expect((await todayCards(page)).hottest).toBe(
		'ดัชนีความร้อนสูงสุด กรุงเทพมหานคร และอีก 76 จังหวัด 38.2 °C เตือนภัย'
	);
});

for (const width of [320, 360, 375, 480, 761, 900, 1024, 1100, 1280, 1440]) {
	test(`keeps every text inside its card with the longest names, at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		// With ties the hottest card has a line more, and its level has the widest badge on both.
		for (const url of [REGIONS_URL, FETCHED_URL]) {
			await page.goto(url);
			await page.evaluate(() => document.fonts.ready);
			for (const name of ['ประจวบคีรีขันธ์', 'นครศรีธรรมราช', 'พระนครศรีอยุธยา']) {
				await page
					.locator('[data-card="hottest"] .name')
					.evaluate((node, text) => (node.textContent = text), name);
				expect(await cardProblems(page), `${name} on ${url}`).toEqual([]);
			}
		}
	});
}

/** What breaks the national cards' texts on the page now; empty when they hold. */
async function cardProblems(page: Page): Promise<string[]> {
	const problems: string[] = [];
	for (const card of await page.locator('[data-card]').all()) {
		const box = (await boxOf(card))!;
		for (const line of await textLines(card))
			if (!inside(line.box, box)) problems.push(`"${line.text}" leaves its card`);
	}
	const levels = ['first-level', 'second-level'].map((id) => page.locator(`[data-card="${id}"]`));
	const numbers: number[] = [];
	for (const card of levels) {
		const heading = await textLines(card.getByRole('heading'));
		if (new Set(heading.map(({ box }) => box.top)).size !== 1)
			problems.push(`"${heading[0].text}" is on more than one line`);
		numbers.push((await textLines(card.locator('.count')))[0].box.top);
	}
	if (Math.abs(numbers[0] - numbers[1]) >= 0.5)
		problems.push(`the numbers are at ${numbers.join(' and ')} px`);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	if (overflow) problems.push(`the page scrolls ${overflow} px sideways`);
	return problems;
}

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
	await expect(badges).toHaveText([levelLabel, 'อันตรายมาก', levelLabel, levelLabel]);
});
