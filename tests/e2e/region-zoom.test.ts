import { expect, test, type Page } from '@playwright/test';
import { regionOf, regions, type Region } from '../../src/lib/reference/regions.ts';
import { FETCHED_URL } from './database.ts';
import {
	boxOf,
	drawnProvinces,
	everyProvinceButton,
	everyProvinceDialog,
	mapCanvas,
	pageSections,
	regionSelect,
	tooltipProblems,
	zoomProblems
} from './page-layout.ts';
import { pointInsideProvince } from './province-point.ts';
import { expectedProvinces, expectedTooltip } from './scenario.ts';

test.use({ baseURL: FETCHED_URL });

const WHOLE_COUNTRY = 'ทั่วประเทศ';
const BANGKOK = '10';
const CHONBURI = '20';
const PHITSANULOK = '65';

const tooltip = (page: Page) => page.getByRole('tooltip');
const regionName = (region: Region) => regions.find((r) => r.region === region)!.name;
const nameInRanking = (page: Page, provCode: string) =>
	pageSections(page).ranking.getByRole('button', { name: expectedProvinces[provCode].name });

/** Loads the page and waits until it has hydrated: a choice before that does nothing. */
const open = (page: Page) => page.goto('/', { waitUntil: 'networkidle' });

const zoomTo = (page: Page, region: Region) =>
	regionSelect(page).selectOption({ label: regionName(region) });

/** The choice and the map agree on what is shown: a Region, or the whole country for null. */
async function expectShown(page: Page, region: Region | null) {
	await expect(regionSelect(page).locator('option:checked')).toHaveText(
		region ? regionName(region) : WHOLE_COUNTRY
	);
	expect(await zoomProblems(page, region)).toEqual([]);
}

async function expectPinned(page: Page, provCode: string) {
	const highlighted = page.locator('svg path[data-highlighted]');
	await expect(highlighted).toHaveCount(1);
	await expect(highlighted).toHaveAttribute('data-prov-code', provCode);
	await expect(tooltip(page)).toHaveText(expectedTooltip(provCode), { useInnerText: true });
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'true');
}

async function pointInside(page: Page, provCode: string) {
	const point = await pointInsideProvince(page, provCode);
	expect(point, `a point inside province ${provCode}`).not.toBeNull();
	return point!;
}

/** The Provinces that reach furthest to each side of the map as it is drawn now. */
async function outermost(page: Page, region: Region): Promise<string[]> {
	const drawn = (await drawnProvinces(page)).filter((p) => regionOf.get(p.provCode) === region);
	const furthest = (side: (box: (typeof drawn)[number]['box']) => number) =>
		drawn.reduce((a, b) => (side(b.box) > side(a.box) ? b : a)).provCode;
	return [
		...new Set([
			furthest((b) => -b.left),
			furthest((b) => -b.top),
			furthest((b) => b.right),
			furthest((b) => b.bottom)
		])
	];
}

test('offers the whole country, chosen at first, and the six Regions', async ({ page }) => {
	await open(page);
	await expect(regionSelect(page).getByRole('option')).toHaveText([
		WHOLE_COUNTRY,
		...regions.map(({ name }) => name)
	]);
	await expectShown(page, null);
});

for (const viewport of [
	{ width: 1280, height: 900 },
	{ width: 360, height: 800 }
]) {
	test(`zooms to each Region in a map of the same size, with its tooltips inside, at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await open(page);
		const size = (await mapCanvas(page).boundingBox())!;
		for (const { region } of regions) {
			await zoomTo(page, region);
			await expectShown(page, region);
			const zoomed = (await mapCanvas(page).boundingBox())!;
			expect(zoomed.width, region).toBeCloseTo(size.width, 1);
			expect(zoomed.height, region).toBeCloseTo(size.height, 1);
			for (const provCode of await outermost(page, region)) {
				const point = await pointInside(page, provCode);
				await page.mouse.click(point.x, point.y);
				await expect(tooltip(page)).toHaveAttribute('data-pinned', 'true');
				expect(await tooltipProblems(page, point), `${region}: ${provCode}`).toEqual([]);
				await page.keyboard.press('Escape');
			}
		}
		await regionSelect(page).selectOption({ label: WHOLE_COUNTRY });
		await expectShown(page, null);
	});
}

test('changes nothing on the page but the map, and the hidden table keeps all 77 Provinces', async ({
	page
}) => {
	await open(page);
	const { map, ...others } = pageSections(page);
	const table = map.getByRole('table', { name: 'ระดับความเสี่ยงวันนี้รายจังหวัด' });
	const read = async () => ({
		table: await table.innerText(),
		others: await Promise.all(Object.values(others).map((section) => section.innerHTML()))
	});
	const before = await read();
	for (const { region } of regions) {
		await zoomTo(page, region);
		await expectShown(page, region);
		expect(await read(), region).toEqual(before);
	}
	await expect(table.locator('tbody tr')).toHaveCount(77);
});

test('a touch in a zoomed map shows and pins a Province, with the tooltip at the finger', async ({
	browser,
	browserName
}) => {
	test.skip(browserName === 'firefox', 'Playwright does not emulate touch in Firefox');
	const context = await browser.newContext({
		baseURL: FETCHED_URL,
		hasTouch: true,
		isMobile: true,
		viewport: { width: 360, height: 800 }
	});
	const page = await context.newPage();
	await open(page);
	await zoomTo(page, 'central');
	const bangkok = await pointInside(page, BANGKOK);

	await page.touchscreen.tap(bangkok.x, bangkok.y);
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'false');
	await expect(tooltip(page)).toHaveText(expectedTooltip(BANGKOK), { useInnerText: true });
	expect(await tooltipProblems(page, bangkok)).toEqual([]);

	await page.touchscreen.tap(bangkok.x, bangkok.y);
	await expectPinned(page, BANGKOK);
	expect(await tooltipProblems(page, bangkok)).toEqual([]);
	await context.close();
});

test('a change of Region keeps a pin inside it and drops one outside', async ({ page }) => {
	await open(page);
	await nameInRanking(page, BANGKOK).click();
	await zoomTo(page, 'central');
	await expectPinned(page, BANGKOK);
	await expectShown(page, 'central');

	await zoomTo(page, 'east');
	await expect(tooltip(page)).toHaveCount(0);
	await expect(nameInRanking(page, BANGKOK)).toHaveAttribute('aria-pressed', 'false');
	await expectShown(page, 'east');
});

test('a Province outside the Region chosen from the ranking brings the whole country back', async ({
	page
}) => {
	await open(page);
	await zoomTo(page, 'east');
	await nameInRanking(page, CHONBURI).click();
	await expectPinned(page, CHONBURI);
	await expectShown(page, 'east');

	await nameInRanking(page, BANGKOK).click();
	await expectPinned(page, BANGKOK);
	await expectShown(page, null);
});

test('so does one chosen from the dialog', async ({ page }) => {
	await open(page);
	await zoomTo(page, 'east');
	await everyProvinceButton(page).click();
	await everyProvinceDialog(page)
		.getByRole('button', { name: expectedProvinces[PHITSANULOK].name })
		.click();
	await expectPinned(page, PHITSANULOK);
	await expectShown(page, null);
});

test('a faded Province still shows and pins where it is pressed, and the map stays zoomed', async ({
	page
}) => {
	await open(page);
	await zoomTo(page, 'east');
	const bangkok = await pointInside(page, BANGKOK);
	await page.mouse.click(bangkok.x, bangkok.y);
	await expectPinned(page, BANGKOK);
	expect(await tooltipProblems(page, bangkok)).toEqual([]);
	await expectShown(page, 'east');
});

test('the keyboard chooses a Region, with a focus ring to see', async ({ page, isMobile }) => {
	test.skip(isMobile, 'a phone opens its own picker');
	await open(page);
	await regionSelect(page).focus();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Tab');
	await expectShown(page, 'north');
	await page.keyboard.press('Shift+Tab');
	await expect(regionSelect(page)).toBeFocused();
	await expect(regionSelect(page)).toHaveCSS('outline-style', 'solid');
	await expect(regionSelect(page)).toHaveCSS('outline-color', 'rgb(255, 255, 255)');
});

test('a reload, or coming back to the page, never shows a Region the choice does not name', async ({
	page
}) => {
	await open(page);
	await zoomTo(page, 'south');
	await expectShown(page, 'south');
	await page.reload({ waitUntil: 'networkidle' });
	await expectShown(page, null);

	await zoomTo(page, 'south');
	await page.goto('/health');
	await page.goBack({ waitUntil: 'networkidle' });
	const chosen = await regionSelect(page).locator('option:checked').innerText();
	await expectShown(page, chosen === WHOLE_COUNTRY ? null : 'south');
});

test('a choice made before the page is ready leaves the choice and the map alike', async ({
	page
}) => {
	const { promise: ready, resolve: letScriptsLoad } = Promise.withResolvers<void>();
	await page.route('**/*.js', async (route) => {
		await ready;
		await route.continue();
	});
	await page.goto('/', { waitUntil: 'commit' });
	await zoomTo(page, 'south');
	letScriptsLoad();
	await page.waitForLoadState('networkidle');
	const chosen = await regionSelect(page).locator('option:checked').innerText();
	await expectShown(page, chosen === WHOLE_COUNTRY ? null : 'south');
});

test('marks a pinned Province with a line along its shape and no box around it', async ({
	page
}) => {
	await open(page);
	await nameInRanking(page, CHONBURI).click();
	await expectPinned(page, CHONBURI);
	const outlines = await mapCanvas(page)
		.locator('svg path')
		.evaluateAll((paths) => paths.map((path) => getComputedStyle(path).outlineStyle));
	expect(new Set(outlines)).toEqual(new Set(['none']));
	const line = mapCanvas(page).locator('svg path:not([data-prov-code])');
	await expect(line).toHaveCount(1);
	await expect(line).toHaveCSS('stroke', 'rgb(30, 63, 115)');
	const chonburi = page.locator(`path[data-prov-code="${CHONBURI}"]`);
	expect(await line.getAttribute('d')).toBe(await chonburi.getAttribute('d'));
});

test('the choice fits the card and is easy to tap at 320 px', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 800 });
	await open(page);
	const select = (await boxOf(regionSelect(page)))!;
	const card = (await boxOf(pageSections(page).map))!;
	expect(select.right).toBeLessThanOrEqual(card.right);
	expect(select.bottom - select.top).toBeGreaterThanOrEqual(44);
	// iOS zooms the page into a field with smaller text.
	const fontSize = await regionSelect(page).evaluate((node) => getComputedStyle(node).fontSize);
	expect(parseFloat(fontSize)).toBeGreaterThanOrEqual(16);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBe(0);
});
