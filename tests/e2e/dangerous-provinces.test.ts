import { expect, test, type Page } from '@playwright/test';
import { provinces } from '../../src/lib/reference/index.ts';
import { FETCHED_URL } from './database.ts';
import { pointInsideProvince } from './province-point.ts';
import { expectedProvinces, expectedTooltip } from './scenario.ts';

test.use({ baseURL: FETCHED_URL });

const BANGKOK = '10';
const CHONBURI = '20';
const PHITSANULOK = '65';

const lists = (page: Page) => page.getByRole('region', { name: 'จังหวัดระดับอันตรายมากและอันตราย' });
const listButton = (page: Page, provCode: string) =>
	lists(page).getByRole('button', { name: expectedProvinces[provCode].name });
const highlighted = (page: Page) => page.locator('svg path[data-highlighted]');
const tooltip = (page: Page) => page.getByRole('tooltip');

/** Loads the page and waits until it has hydrated: a press before that does nothing. */
const open = (page: Page) => page.goto('/', { waitUntil: 'networkidle' });

async function pointInside(page: Page, provCode: string) {
	const point = await pointInsideProvince(page, provCode);
	expect(point, `a point inside province ${provCode}`).not.toBeNull();
	return point!;
}

async function expectPinned(page: Page, provCode: string) {
	await expect(highlighted(page)).toHaveCount(1);
	await expect(highlighted(page)).toHaveAttribute('data-prov-code', provCode);
	await expect(tooltip(page)).toHaveText(expectedTooltip(provCode), { useInnerText: true });
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'true');
}

async function expectNothingShown(page: Page) {
	await expect(highlighted(page)).toHaveCount(0);
	await expect(tooltip(page)).toHaveCount(0);
}

test('lists today’s Provinces at อันตรายมาก and at อันตราย, with their Heat Index', async ({
	page
}) => {
	await open(page);
	await expect(lists(page).getByRole('heading', { level: 3 })).toHaveText([
		'อันตรายมาก 1 จังหวัด',
		'อันตราย 1 จังหวัด'
	]);
	await expect(
		lists(page)
			.getByRole('list', { name: /อันตรายมาก/ })
			.getByRole('button')
	).toHaveText(['กรุงเทพมหานคร 59.5 °C']);
	await expect(
		lists(page)
			.getByRole('list', { name: /^อันตราย / })
			.getByRole('button')
	).toHaveText(['ชลบุรี 46.8 °C']);
});

test('a tap on a name highlights that Province on the map and pins its tooltip; a second tap unpins', async ({
	page
}) => {
	await open(page);
	await expectNothingShown(page);

	await listButton(page, CHONBURI).click();
	await expectPinned(page, CHONBURI);
	await expect(listButton(page, CHONBURI)).toHaveAttribute('aria-pressed', 'true');

	await listButton(page, BANGKOK).click();
	await expectPinned(page, BANGKOK);
	await expect(listButton(page, CHONBURI)).toHaveAttribute('aria-pressed', 'false');

	await listButton(page, BANGKOK).click();
	await expectNothingShown(page);
	await expect(listButton(page, BANGKOK)).toHaveAttribute('aria-pressed', 'false');
});

test('a mouse pins a hovered Province with a click, keeps it while moving on, and unpins with a second click', async ({
	page,
	hasTouch
}) => {
	test.skip(hasTouch, 'a touch screen has no hover; the touch test covers it');
	await open(page);
	const chonburi = await pointInside(page, CHONBURI);
	const phitsanulok = await pointInside(page, PHITSANULOK);

	await page.mouse.move(chonburi.x, chonburi.y);
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'false');
	await page.mouse.down();
	await page.mouse.up();
	await expectPinned(page, CHONBURI);

	await page.mouse.move(phitsanulok.x, phitsanulok.y);
	await expectPinned(page, CHONBURI);

	await page.mouse.move(chonburi.x, chonburi.y);
	await page.mouse.down();
	await page.mouse.up();
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'false');
	await page.mouse.move(0, 0);
	await expectNothingShown(page);
});

test('a touch shows a Province, a second touch pins its tooltip and a third unpins it', async ({
	browser,
	browserName
}) => {
	test.skip(browserName === 'firefox', 'Playwright does not emulate touch in Firefox');
	const context = await browser.newContext({
		baseURL: FETCHED_URL,
		hasTouch: true,
		isMobile: browserName !== 'firefox',
		viewport: { width: 393, height: 852 }
	});
	const page = await context.newPage();
	await open(page);
	const chonburi = await pointInside(page, CHONBURI);

	await page.touchscreen.tap(chonburi.x, chonburi.y);
	await expect(tooltip(page)).toHaveText(expectedTooltip(CHONBURI), { useInnerText: true });
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'false');

	await page.touchscreen.tap(chonburi.x, chonburi.y);
	await expectPinned(page, CHONBURI);

	await page.touchscreen.tap(chonburi.x, chonburi.y);
	await expectNothingShown(page);
	await context.close();
});

test('the keyboard alone highlights, pins and unpins a Province from the list', async ({
	page
}) => {
	await open(page);
	const focusedCode = () =>
		page.evaluate(() => document.activeElement?.getAttribute('data-prov-code') ?? null);
	for (let presses = 0; (await focusedCode()) !== CHONBURI; presses++) {
		expect(presses, 'Tab reaches the Chonburi button').toBeLessThan(20);
		await page.keyboard.press('Tab');
	}

	await page.keyboard.press('Enter');
	await expectPinned(page, CHONBURI);
	await page.keyboard.press('Space');
	await expectNothingShown(page);

	await page.keyboard.press('Shift+Tab');
	expect(await focusedCode()).toBe(BANGKOK);
	await page.keyboard.press('Space');
	await expectPinned(page, BANGKOK);
	await page.keyboard.press('Escape');
	await expectNothingShown(page);
});

test('the accessibility tree gives every Province’s tooltip values without the map', async ({
	page
}) => {
	await open(page);
	const pageTree = await page.locator('body').ariaSnapshot();
	expect(pageTree, 'the map SVG stays out of the accessibility tree').not.toMatch(
		/- (img|graphics)/
	);
	const tree = await page.getByRole('table', { name: 'ระดับความเสี่ยงวันนี้รายจังหวัด' }).ariaSnapshot();
	const rows = [...tree.matchAll(/- row "([^"]+)"/g)].map((match) => match[1]);
	expect(rows[0]).toBe('จังหวัด ระดับ ดัชนีความร้อน อุณหภูมิสูงสุด');
	expect(rows).toHaveLength(1 + 77);
	// Every Province outside expectedProvinces reads the Phitsanulok sample, as Phitsanulok does.
	const sample = expectedProvinces[PHITSANULOK];
	for (const province of provinces) {
		const { label, heatIndex, maxTemp } = expectedProvinces[province.prov_code] ?? sample;
		const values = heatIndex ? `${heatIndex} °C ${maxTemp} °C` : '— —';
		expect(
			rows.find((r) => r.startsWith(`${province.prov_th} `)),
			province.prov_th
		).toBe(`${province.prov_th} ${label} ${values}`);
	}
});
