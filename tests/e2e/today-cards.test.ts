import { expect, test, type Page } from '@playwright/test';
import { mapLevelStyle, type MapLevel } from '../../src/lib/map-level.ts';
import { runFetchTmdEntry } from '../../src/lib/server/testing/fetch-tmd-entry.ts';
import {
	COOL_PORT,
	E2E_URL,
	EXPIRED_URL,
	FETCH_AT,
	FETCHED_NOW,
	FETCHED_URL,
	FULL_URL,
	NEXT_MORNING_URL,
	REGIONS_URL
} from './database.ts';
import {
	boxOf,
	dataTimeStamp,
	infoButton,
	inside,
	pageSections,
	sidewaysScroll,
	textLines
} from './page-layout.ts';
import {
	coolRespond,
	expectedCardsApart,
	expectedCoolCards,
	expectedNational,
	expectedTodayCards,
	NO_DATA_TODAY_CARDS,
	todayCards
} from './scenario.ts';
import { startServer } from './server.ts';

test.use({ baseURL: FETCHED_URL });

test('heads the page and its document with the new name', async ({ page }) => {
	const name = 'สถานการณ์ดัชนีความร้อนและการแจ้งเตือนภัยสุขภาพ (Heat Index Dashboard)';
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	await expect(page).toHaveTitle(name);
	await page.goto('/dashboard-image');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	await expect(page).toHaveTitle(`ภาพแดชบอร์ด ${name}`);
});

/** What the page said before #114. The Dashboard Image keeps a "ข้อมูล ณ 13 ธ.ค." in its corner. */
const OLD_TEXTS = [
	'ดัชนีความร้อนรายจังหวัด',
	'ดัชนีความร้อนเฉลี่ย',
	'จำแนกตามระดับความเสี่ยง',
	'10 จังหวัด',
	'วันข้างหน้า',
	'พรุ่งนี้',
	'คาดการณ์สูงสุดวันนี้',
	'(ข้อมูล ณ',
	'ที่มา: WeatherAPI.com'
];

test('has none of the old name, headings and data-time wording, on the page and the Dashboard Image', async ({
	page
}) => {
	for (const url of [FETCHED_URL, NEXT_MORNING_URL, EXPIRED_URL]) {
		for (const path of ['/', '/dashboard-image']) {
			await page.goto(url + path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			const html = await page.content();
			const left = OLD_TEXTS.filter((text) => html.includes(text));
			expect(left, url + path).toEqual([]);
			if (path === '/') expect(html, url).not.toMatch(/ข้อมูล ณ \d/);
		}
	}
});

for (const { when, url, stamp } of [
	{ when: 'of today', url: FETCHED_URL, stamp: expectedNational.stamp },
	{
		when: 'of yesterday',
		url: NEXT_MORNING_URL,
		stamp: 'ข้อมูล ณ วันที่ 13 ธ.ค. 2569 เวลา 06.00 น.'
	},
	{
		when: 'without a reading today',
		url: EXPIRED_URL,
		stamp: 'ข้อมูล ณ วันที่ 12 ธ.ค. 2569 เวลา 06.00 น.'
	}
]) {
	test(`says under the name when the data was fetched, for a Data Time ${when}`, async ({
		page
	}) => {
		await page.goto(url);
		await expect(dataTimeStamp(page)).toHaveText(stamp);
		const heading = (await boxOf(pageSections(page).heading))!;
		expect((await boxOf(dataTimeStamp(page)))!.top).toBeGreaterThanOrEqual(heading.bottom);
	});
}

test('has no data-time line without a Data Time', async ({ page }) => {
	await page.goto(E2E_URL);
	await expect(pageSections(page).heading).toBeVisible();
	await expect(page.getByRole('banner').getByText('ข้อมูล ณ')).toHaveCount(0);
});

for (const width of [320, 360, 390, 760, 761, 900, 1024, 1179, 1180, 1280, 1440]) {
	test(`keeps the data-time line and the save button in one row, breaking the line only before "เวลา", at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await page.evaluate(() => document.fonts.ready);
		const lines = await textLines(dataTimeStamp(page));
		// A part that broke would give a line for each of its pieces.
		expect(lines.map(({ text }) => text)).toEqual(['ข้อมูล ณ วันที่ 13 ธ.ค. 2569', 'เวลา 06.00 น.']);

		const stamp = (await boxOf(dataTimeStamp(page)))!;
		const info = (await boxOf(infoButton(page, 'ค่าของแต่ละจังหวัดมาจากไหน')))!;
		const save = (await boxOf(page.getByRole('link', { name: /^บันทึกเป็นภาพ/ })))!;
		expect(info.left).toBeGreaterThanOrEqual(stamp.right);
		expect(save.left).toBeGreaterThanOrEqual(info.right);
		expect(save.top).toBeLessThan(stamp.bottom);
		expect(save.bottom).toBeGreaterThan(stamp.top);
		const { cards } = pageSections(page);
		expect(save.right, 'inside the gutter').toBeLessThanOrEqual((await boxOf(cards))!.right + 0.5);
	});
}

/** The colours of a card at `level`, as `coloursOf` reads them. */
const inColoursOf = (level: MapLevel) => {
	const { color, ink, tint } = mapLevelStyle[level];
	return { tint, border: color, band: { color, ink } };
};

/** The colours of a card, and of its title band where it has one. */
const coloursOf = (page: Page, card: string) =>
	page.locator(`[data-card="${card}"]`).evaluate((node) => {
		const hex = (colour: string) => {
			const [r, g, b] = colour.match(/\d+/g)!.map(Number);
			return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
		};
		const { backgroundColor, borderColor } = getComputedStyle(node);
		const band = node.querySelector('.band');
		return {
			tint: hex(backgroundColor),
			border: hex(borderColor),
			band: band && {
				color: hex(getComputedStyle(band).backgroundColor),
				ink: hex(getComputedStyle(band).color)
			}
		};
	});

test('colours the level cards and the hottest card by their levels, and grey without a reading', async ({
	page
}) => {
	for (const { url, hottest, grey } of [
		{ url: FETCHED_URL, hottest: 'extreme-danger', grey: false },
		{ url: FULL_URL, hottest: 'warning', grey: false },
		{ url: EXPIRED_URL, hottest: 'no-data', grey: true }
	] as const) {
		await page.goto(url);
		expect(await coloursOf(page, 'hottest'), url).toEqual(inColoursOf(hottest));
		for (const card of ['extreme-danger', 'danger', 'warning', 'watch'] as const) {
			expect(await coloursOf(page, card), `${card} on ${url}`).toEqual({
				...inColoursOf(grey ? 'no-data' : card),
				band: null
			});
		}
		expect((await coloursOf(page, 'averages')).band).toEqual({ color: '#1e3f73', ink: '#ffffff' });
	}
});

test('draws the hottest card at ปกติ in the colours of that level, with its temperature, and no card grey', async ({
	page,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'it starts its own server, so one project runs it');
	const databasePath = test.info().outputPath('cool.db');
	const server = await startServer({
		PORT: String(COOL_PORT),
		DATABASE_PATH: databasePath,
		FIXED_NOW: FETCHED_NOW.toISOString()
	});
	try {
		const [fetched] = (
			await runFetchTmdEntry({ databasePath, now: FETCH_AT, respond: coolRespond })
		).results;
		expect(fetched.status, fetched.stderr).toBe(0);
		await page.goto(`http://127.0.0.1:${COOL_PORT}/`);
		expect(await todayCards(page)).toEqual(expectedCoolCards);
		expect(await coloursOf(page, 'hottest')).toEqual(inColoursOf('normal'));
		for (const level of ['extreme-danger', 'danger', 'warning', 'watch'] as const)
			expect(await coloursOf(page, level)).toEqual({ ...inColoursOf(level), band: null });
	} finally {
		await server.stop();
	}
});

test('shows the four Risk Levels highest first, the averages and the hottest Province, on the page and the Dashboard Image', async ({
	page
}) => {
	for (const path of ['/', '/dashboard-image']) {
		await page.goto(path);
		expect(await todayCards(page)).toEqual(expectedTodayCards());
	}
});

test('says 0 for a level without a Province, and how many others are as hot as the one named', async ({
	page
}) => {
	await page.goto(FULL_URL);
	const { levels, hottest } = await todayCards(page);
	expect(levels).toEqual([
		'ระดับอันตรายมาก 0 จังหวัด',
		'ระดับอันตราย 0 จังหวัด',
		'ระดับเตือนภัย 77 จังหวัด',
		'ระดับเฝ้าระวัง 0 จังหวัด'
	]);
	expect(hottest).toBe(
		'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด กรุงเทพมหานคร และอีก 76 จังหวัด 38.2 °C เตือนภัย อุณหภูมิสูงสุด 34.1 °C'
	);

	await page.goto(REGIONS_URL);
	expect(await todayCards(page)).toMatchObject(expectedCardsApart);
});

test('claims no count and no value without a reading today', async ({ page }) => {
	await page.goto(EXPIRED_URL);
	expect(await todayCards(page)).toEqual(NO_DATA_TODAY_CARDS);
});

for (const width of [320, 360, 390, 760, 761, 900, 1024, 1179, 1180, 1280, 1440]) {
	test(`keeps every text inside its card with the longest names and a tie, at ${width} px`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 900 });
		// With ties the hottest card has a line more, and its level has the widest badge on both.
		for (const url of [REGIONS_URL, FETCHED_URL, EXPIRED_URL]) {
			await page.goto(url);
			await page.evaluate(() => document.fonts.ready);
			expect(await cardProblems(page), url).toEqual([]);
			if (url === EXPIRED_URL) continue;
			for (const name of ['ประจวบคีรีขันธ์', 'นครศรีธรรมราช', 'พระนครศรีอยุธยา']) {
				await page
					.locator('[data-card="hottest"] .name')
					.evaluate((node, text) => (node.textContent = text), name);
				expect(await cardProblems(page), `${name} on ${url}`).toEqual([]);
			}
		}
	});
}

/** What breaks the texts of the page's cards now; empty when they hold. */
async function cardProblems(page: Page): Promise<string[]> {
	const problems: string[] = [];
	for (const card of await page.locator('[data-card]').all()) {
		const box = (await boxOf(card))!;
		const lines = await textLines(card);
		for (const { text, box: line } of lines)
			if (!inside(line, box)) problems.push(`"${text}" leaves its card`);
		const info = (await boxOf(card.getByRole('button')))!;
		if (!inside(info, box)) problems.push(`the info button of "${lines[0].text}" leaves its card`);
		for (const { text, box: line } of lines) {
			const over = line.right > info.left + 0.5 && line.left < info.right;
			if (over && line.bottom > info.top && line.top < info.bottom)
				problems.push(`"${text}" runs under the info button`);
		}
	}
	const numbers: number[] = [];
	for (const card of await pageSections(page).cards.locator('[data-card]').all()) {
		const heading = await textLines(card.getByRole('heading'));
		if (heading.length !== 1) problems.push(`"${heading[0].text}" is on more than one line`);
		const count = (await textLines(card.locator('.count')))[0].box.top;
		numbers.push(count - (await boxOf(card))!.top);
	}
	if (Math.max(...numbers) - Math.min(...numbers) >= 0.5)
		problems.push(`the numbers are ${numbers.join(', ')} px down their cards`);
	const overflow = await sidewaysScroll(page);
	if (overflow) problems.push(`the page scrolls ${overflow} px sideways`);
	return problems;
}

test('every level badge names its level in text', async ({ page }) => {
	await page.goto('/');
	await expect(pageSections(page).summary.locator('[data-level]')).toHaveText([
		'เตือนภัย',
		'อันตรายมาก'
	]);
});
