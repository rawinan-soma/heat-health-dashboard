import { expect, test, type Page } from '@playwright/test';
import { FETCHED_URL } from './database.ts';
import { expectedExplanations } from './expected-explanations.ts';
import { boxOf, infoButton, inside, mapCanvas, pageSections } from './page-layout.ts';
import { expectedProvinces } from './scenario.ts';

test.use({ baseURL: FETCHED_URL });

const CHONBURI = '20';
const LEVELS = ['อันตรายมาก', 'อันตราย', 'เตือนภัย', 'เฝ้าระวัง'];
const { source, levels, averages, hottest, trend, regions, map, ranking } = expectedExplanations;

/** Each info button on the page, by what it explains, with the dialog it opens. */
const buttons = [
	{ about: source.title, explains: source },
	...LEVELS.map((level) => ({ about: `จำนวนจังหวัดระดับ${level}`, explains: levels })),
	...[map, averages, hottest, ranking, trend, regions].map((explains) => ({
		about: explains.title,
		explains
	}))
];

const dialog = (page: Page) => page.getByRole('dialog');
const closeButton = (page: Page) => dialog(page).getByRole('button', { name: 'ปิด', exact: true });
const tooltip = (page: Page) => page.getByRole('tooltip');

/** Loads the page and waits until it has hydrated: a press before that does nothing. */
const open = (page: Page) => page.goto('/', { waitUntil: 'networkidle' });

const pinChonburi = (page: Page) =>
	pageSections(page)
		.ranking.getByRole('button', { name: expectedProvinces[CHONBURI].name })
		.click();

async function expectPinned(page: Page) {
	await expect(tooltip(page)).toContainText(expectedProvinces[CHONBURI].name);
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'true');
}

async function expectClosed(page: Page, about: string) {
	await expect(dialog(page)).toHaveCount(0);
	await expect(infoButton(page, about)).toBeFocused();
}

test('every info button names what it explains, and opens its dialog with the text of #114', async ({
	page
}) => {
	await open(page);
	await expect(page.getByRole('button', { name: /^คำอธิบาย: / })).toHaveCount(buttons.length);
	for (const { about, explains } of buttons) {
		await infoButton(page, about).click();
		await expect(dialog(page)).toHaveAccessibleName(explains.title);
		await expect(dialog(page).getByRole('heading')).toHaveText(explains.title);
		await expect(dialog(page).locator('p, li')).toHaveText(explains.texts, { useInnerText: true });
		await closeButton(page).press('Enter');
		await expectClosed(page, about);
	}
});

test('the page does not send the texts before a dialog opens', async ({ request }) => {
	const html = await (await request.get('/')).text();
	expect(html).toContain(source.title);
	expect(html).not.toContain(source.texts[0]);
});

for (const { about, explains } of buttons.filter((_, i) => [0, 1, 7, 9].includes(i))) {
	test(`"${about}" closes with its button, Escape and the backdrop, gives the focus back and keeps the pin`, async ({
		page
	}) => {
		await open(page);
		await pinChonburi(page);
		for (const close of [
			() => closeButton(page).click(),
			() => page.keyboard.press('Escape'),
			() => page.mouse.click(5, 5)
		]) {
			await infoButton(page, about).click();
			await expect(dialog(page)).toHaveAccessibleName(explains.title);
			await close();
			await expectClosed(page, about);
			await expectPinned(page);
		}
		await page.keyboard.press('Escape');
		await expect(tooltip(page), 'the next Escape drops the pin').toHaveCount(0);
	});
}

test('an Escape held down closes a dialog and keeps the pin', async ({ page }) => {
	await open(page);
	await pinChonburi(page);
	await infoButton(page, map.title).click();
	await page.keyboard.down('Escape');
	await expectClosed(page, map.title);
	await page.keyboard.down('Escape');
	await page.keyboard.up('Escape');
	await expectPinned(page);
});

test('the keyboard alone opens a dialog, moves inside it and closes it', async ({
	page,
	browserName
}) => {
	test.skip(browserName === 'webkit', 'mobile WebKit does not move the focus to a button with Tab');
	await open(page);
	await infoButton(page, averages.title).focus();
	await page.keyboard.press('Enter');
	await expect(closeButton(page)).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(dialog(page).getByRole('group', { name: averages.title })).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(closeButton(page)).toBeFocused();
	await page.keyboard.press('Enter');
	await expectClosed(page, averages.title);

	await page.keyboard.press('Space');
	await expect(dialog(page)).toBeVisible();
	await page.keyboard.press('Space');
	await expectClosed(page, averages.title);
});

test('a held Enter opens a dialog once', async ({ page }) => {
	await open(page);
	await infoButton(page, regions.title).focus();
	await page.keyboard.down('Enter');
	await expect(dialog(page)).toBeVisible();
	await page.keyboard.down('Enter');
	await expect(dialog(page)).toBeVisible();
	await page.keyboard.up('Enter');
});

test('a finger opens a dialog anywhere on a 44 px target, and closes it on the button and the backdrop', async ({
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
	for (const { about, explains } of buttons) {
		const button = infoButton(page, about);
		await button.evaluate((node) => node.scrollIntoView({ block: 'center' }));
		const box = (await boxOf(button))!;
		const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
		const reach = 21;
		for (const [dx, dy] of [
			[-reach, 0],
			[reach, 0],
			[0, -reach],
			[0, reach]
		]) {
			const name = await page.evaluate(
				([px, py]) =>
					document.elementFromPoint(px, py)?.closest('button')?.getAttribute('aria-label') ?? null,
				[x + dx, y + dy]
			);
			expect(name, `${dx}, ${dy} from the centre`).toBe(`คำอธิบาย: ${about}`);
		}
		await page.touchscreen.tap(x, y);
		await expect(dialog(page)).toHaveAccessibleName(explains.title);
		await page.keyboard.press('Escape');
		await expectClosed(page, about);
	}
	await infoButton(page, map.title).tap();
	await closeButton(page).tap();
	await expectClosed(page, map.title);

	await infoButton(page, map.title).tap();
	await expect(dialog(page)).toBeVisible();
	// Longer than a double tap, whose second tap the page ignores.
	await page.waitForTimeout(600);
	await page.touchscreen.tap(180, 5);
	await expectClosed(page, map.title);
	await expect(tooltip(page)).toHaveCount(0);
	await context.close();
});

test('a drag between the dialog and the backdrop does not close it, either way', async ({
	page
}) => {
	await open(page);
	await infoButton(page, source.title).click();
	const box = (await boxOf(dialog(page)))!;
	const within = [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const;
	const outside = [box.left / 2, box.top / 2] as const;
	for (const [from, to] of [
		[within, outside],
		[outside, within]
	]) {
		await page.mouse.move(...from);
		await page.mouse.down();
		await page.mouse.move(...to, { steps: 4 });
		await page.mouse.up();
		await expect(dialog(page)).toBeVisible();
	}
	await page.mouse.click(...outside);
	await expect(dialog(page)).toHaveCount(0);
});

test('a double click on the backdrop closes the dialog and pins no Province under it', async ({
	page
}) => {
	await open(page);
	await mapCanvas(page).scrollIntoViewIfNeeded();
	await infoButton(page, map.title).click();
	const { top: dialogTop, bottom: dialogBottom } = (await boxOf(dialog(page)))!;
	const at = await mapCanvas(page).evaluate(
		(canvas, [top, bottom]) => {
			const { left, right } = canvas.getBoundingClientRect();
			for (let y = 0; y < innerHeight; y += 4) {
				if (y > top - 10 && y < bottom + 10) continue;
				for (let x = Math.ceil(left); x < right; x += 4)
					for (const path of canvas.querySelectorAll<SVGPathElement>('path[data-prov-code]')) {
						const toMap = path.getScreenCTM()!.inverse();
						// Well inside, as the page moves by a scrollbar's width when the dialog closes.
						const wellInside = [-12, 0, 12].every((dx) =>
							path.isPointInFill(new DOMPoint(x + dx, y).matrixTransform(toMap))
						);
						if (wellInside) return { x, y };
					}
			}
			return null;
		},
		[dialogTop, dialogBottom] as const
	);
	expect(at, 'a Province beside the dialog').not.toBeNull();
	await page.mouse.dblclick(at!.x, at!.y);
	await expect(dialog(page)).toHaveCount(0);
	expect(
		await page.evaluate(
			({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('path[data-prov-code]')),
			at!
		),
		'a Province was under the pointer'
	).toBe(true);
	await expect(page.locator('[data-pinned="true"]')).toHaveCount(0);
});

test('a text taller than the screen scrolls inside the dialog, by the keyboard too', async ({
	page,
	browserName
}) => {
	const viewport = { width: 360, height: 420 };
	await page.setViewportSize(viewport);
	await open(page);
	await infoButton(page, source.title).click();
	const screen = { left: 0, top: 0, right: viewport.width, bottom: viewport.height };
	expect(inside((await boxOf(dialog(page)))!, screen)).toBe(true);
	const last = dialog(page).getByText(source.texts[3]);
	await expect(last).not.toBeInViewport();
	const pageAt = await page.evaluate(() => scrollY);

	if (browserName === 'webkit') await last.scrollIntoViewIfNeeded();
	else {
		await page.keyboard.press('Tab');
		await page.keyboard.press('End');
	}
	await expect(last).toBeInViewport({ ratio: 1 });
	await expect(closeButton(page)).toBeInViewport({ ratio: 1 });
	expect(await page.evaluate(() => scrollY), 'the page behind').toBe(pageAt);
});

test('the focus ring of an info button shows on every ground', async ({ page, browserName }) => {
	test.skip(browserName === 'webkit', 'mobile WebKit does not move the focus to a button with Tab');
	await open(page);
	for (const [about, colour] of [
		[averages.title, 'rgb(255, 255, 255)'],
		[hottest.title, 'rgb(255, 255, 255)'],
		[`จำนวนจังหวัดระดับ${LEVELS[2]}`, 'rgb(26, 29, 33)']
	]) {
		await infoButton(page, about).focus();
		await page.keyboard.press('Shift+Tab');
		await page.keyboard.press('Tab');
		await expect(infoButton(page, about)).toBeFocused();
		await expect(infoButton(page, about)).toHaveCSS('outline-style', 'solid');
		await expect(infoButton(page, about)).toHaveCSS('outline-color', colour);
	}
});
