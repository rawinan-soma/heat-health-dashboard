import { expect, test, type Page } from '@playwright/test';
import { FETCHED_URL } from './database.ts';
import {
	boxOf,
	everyProvinceButton as button,
	everyProvinceDialog as dialog,
	inside
} from './page-layout.ts';
import { expectedEveryProvince, expectedProvinces, expectedTooltip } from './scenario.ts';

test.use({ baseURL: FETCHED_URL });

const CHONBURI = '20';
/** Not among the five hottest. */
const PHITSANULOK = '65';
/** Has no reading. */
const NARATHIWAT = '96';

const nameInDialog = (page: Page, provCode: string) =>
	dialog(page).getByRole('button', { name: expectedProvinces[provCode].name });
const tooltip = (page: Page) => page.getByRole('tooltip');

/** Loads the page, waits until it has hydrated, and opens the dialog. */
async function openDialog(page: Page) {
	await page.goto('/', { waitUntil: 'networkidle' });
	await button(page).click();
	await expect(dialog(page)).toBeVisible();
}

async function expectPinned(page: Page, provCode: string) {
	const highlighted = page.locator('svg path[data-highlighted]');
	await expect(highlighted).toHaveCount(1);
	await expect(highlighted).toHaveAttribute('data-prov-code', provCode);
	await expect(tooltip(page)).toHaveText(expectedTooltip(provCode), { useInnerText: true });
	await expect(tooltip(page)).toHaveAttribute('data-pinned', 'true');
}

async function expectClosed(page: Page) {
	await expect(dialog(page)).toHaveCount(0);
	await expect(button(page)).toBeFocused();
}

test('lists all 77 Provinces, those with a reading by rank and then those without one', async ({
	page
}) => {
	await openDialog(page);
	expect(expectedEveryProvince).toHaveLength(77);
	await expect(dialog(page).locator('tbody tr')).toHaveText(expectedEveryProvince, {
		useInnerText: true
	});
});

test('the close button closes it and gives the focus back', async ({ page }) => {
	await openDialog(page);
	await dialog(page).getByRole('button', { name: 'ปิด', exact: true }).click();
	await expectClosed(page);
	await expect(tooltip(page)).toHaveCount(0);
});

test('a click on the backdrop closes it, gives the focus back and keeps the pin', async ({
	page
}) => {
	await openDialog(page);
	await nameInDialog(page, CHONBURI).click();
	await button(page).click();
	await expect(dialog(page)).toBeVisible();
	await page.mouse.click(5, 5);
	await expectClosed(page);
	await expectPinned(page, CHONBURI);
});

test('Escape closes it, gives the focus back and keeps the pin, which the next Escape drops', async ({
	page
}) => {
	await openDialog(page);
	await nameInDialog(page, CHONBURI).click();
	await expectPinned(page, CHONBURI);

	await button(page).click();
	await expect(dialog(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expectClosed(page);
	await expectPinned(page, CHONBURI);

	await page.keyboard.press('Escape');
	await expect(tooltip(page)).toHaveCount(0);
});

test('an Escape held down closes it and keeps the pin', async ({ page }) => {
	await openDialog(page);
	await nameInDialog(page, CHONBURI).click();
	await button(page).click();
	await expect(dialog(page)).toBeVisible();

	await page.keyboard.down('Escape');
	await expectClosed(page);
	await page.keyboard.down('Escape');
	await page.keyboard.up('Escape');
	await expectPinned(page, CHONBURI);
});

test('Escape keeps the pin when nothing in the dialog has the focus', async ({ page }) => {
	await openDialog(page);
	await nameInDialog(page, CHONBURI).click();
	await button(page).click();
	await dialog(page).getByRole('heading').click();
	await page.keyboard.press('Escape');
	await expect(dialog(page)).toHaveCount(0);
	await expectPinned(page, CHONBURI);
});

test('a click on a name closes it and pins that Province, also one already pinned or without data', async ({
	page
}) => {
	await openDialog(page);
	await nameInDialog(page, PHITSANULOK).click();
	await expectClosed(page);
	await expectPinned(page, PHITSANULOK);

	await button(page).click();
	await expect(nameInDialog(page, PHITSANULOK)).toHaveAttribute('aria-pressed', 'true');
	await nameInDialog(page, PHITSANULOK).click();
	await expectClosed(page);
	await expectPinned(page, PHITSANULOK);

	await button(page).click();
	await nameInDialog(page, NARATHIWAT).click();
	await expectClosed(page);
	await expectPinned(page, NARATHIWAT);
});

test('a double click on a name pins that Province, not the one behind the dialog', async ({
	page
}) => {
	await openDialog(page);
	const name = (await boxOf(nameInDialog(page, CHONBURI)))!;
	const at = [(name.left + name.right) / 2, (name.top + name.bottom) / 2] as const;
	const behind = () =>
		page.evaluate(
			([x, y]) =>
				document.elementFromPoint(x, y)?.closest('button')?.getAttribute('data-prov-code') ?? null,
			at
		);
	await page.mouse.dblclick(...at);
	await expectClosed(page);
	await expectPinned(page, CHONBURI);
	expect(await behind(), 'another name was behind').not.toBe(CHONBURI);
});

test('a double click that opens it chooses no Province, however slow the second click', async ({
	page
}) => {
	// On a phone the button is always under the names, wherever a wide screen puts the ranking.
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto('/', { waitUntil: 'networkidle' });
	// The mouse, unlike a locator's click, does not scroll.
	await button(page).scrollIntoViewIfNeeded();
	const more = (await boxOf(button(page)))!;
	// Near its left edge, where a name in the dialog comes to lie over the button.
	const at = [more.left + 12, (more.top + more.bottom) / 2] as const;
	await page.mouse.click(...at);
	await page.mouse.down({ clickCount: 2 });
	const over = await page.evaluate(
		([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('dialog [data-prov-code]')),
		at
	);
	expect(over, 'a name is under the pointer').toBe(true);
	await page.waitForTimeout(600);
	await page.mouse.up({ clickCount: 2 });
	await expect(dialog(page)).toBeVisible();
	await expect(tooltip(page)).toHaveCount(0);
});

test('a held Enter opens it once', async ({ page }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	await button(page).focus();
	await page.keyboard.down('Enter');
	await expect(dialog(page)).toBeVisible();
	// Without the guard each repeat would close it or open it again.
	await page.keyboard.down('Enter');
	await expect(dialog(page)).toBeVisible();
	await page.keyboard.up('Enter');
});

test('the keyboard alone opens it, moves through it and pins a Province', async ({ page }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	await button(page).focus();
	await page.keyboard.press('Enter');
	await expect(dialog(page)).toBeVisible();

	const focusedCode = () =>
		page.evaluate(() => document.activeElement?.getAttribute('data-prov-code') ?? null);
	for (let presses = 0; presses < 10 && (await focusedCode()) !== CHONBURI; presses++)
		await page.keyboard.press('Tab');
	expect(await focusedCode()).toBe(CHONBURI);
	await page.keyboard.press('Enter');
	await expectClosed(page);
	await expectPinned(page, CHONBURI);
});

test('a touch on a name closes it and pins that Province', async ({ browser, browserName }) => {
	test.skip(browserName === 'firefox', 'Playwright does not emulate touch in Firefox');
	const context = await browser.newContext({
		baseURL: FETCHED_URL,
		hasTouch: true,
		isMobile: true,
		viewport: { width: 393, height: 852 }
	});
	const page = await context.newPage();
	await page.goto('/', { waitUntil: 'networkidle' });
	await button(page).tap();
	await nameInDialog(page, PHITSANULOK).tap();
	await expectClosed(page);
	await expectPinned(page, PHITSANULOK);
	await context.close();
});

for (const viewport of [
	{ width: 1280, height: 900 },
	{ width: 360, height: 800 }
]) {
	test(`scrolls inside the screen under fixed column headings, with the page behind still, at ${viewport.width} px`, async ({
		page,
		browserName
	}) => {
		await page.setViewportSize(viewport);
		await openDialog(page);
		const screen = { left: 0, top: 0, right: viewport.width, bottom: viewport.height };
		expect(inside((await boxOf(dialog(page)))!, screen)).toBe(true);

		const pageAt = await page.evaluate(() => scrollY);
		const heading = dialog(page).getByRole('columnheader', { name: 'อันดับ' });
		const headingBox = await boxOf(heading);
		const last = nameInDialog(page, NARATHIWAT);
		await expect(last).not.toBeInViewport();

		// Playwright has no mouse wheel in mobile WebKit.
		if (browserName !== 'webkit') {
			await dialog(page)
				.getByRole('table')
				.hover({ position: { x: 20, y: 60 } });
			for (let turns = 0; turns < 5; turns++) await page.mouse.wheel(0, 2000);
			await expect(last).toBeInViewport();
			await page.mouse.move(2, 2);
			await page.mouse.wheel(0, 500);
			await nameInDialog(page, '10').focus();
			await expect(last).not.toBeInViewport();
			await page.keyboard.press('PageDown');
			await expect(nameInDialog(page, '10')).not.toBeInViewport();
			// Chromium scrolls smoothly, and a scroll still running would move what is measured next.
			let at = -1;
			await expect
				.poll(async () => {
					const before = at;
					at = await dialog(page)
						.getByRole('table')
						.evaluate((table) => table.getBoundingClientRect().top);
					return at === before;
				})
				.toBe(true);
		}
		await last.focus();
		await expect(last).toBeInViewport({ ratio: 1 });
		expect(await boxOf(heading)).toEqual(headingBox);
		// Mobile WebKit does not move the focus to a button with Tab.
		if (browserName !== 'webkit') {
			for (let presses = 0; presses < 40; presses++) {
				await page.keyboard.press('Shift+Tab');
				const top = await page.evaluate(() => document.activeElement!.getBoundingClientRect().top);
				expect(top, 'clear of the headings').toBeGreaterThanOrEqual(headingBox!.bottom - 1);
			}
		}
		expect(await page.evaluate(() => scrollY), 'the page behind').toBe(pageAt);

		const sideways = await page.evaluate(() =>
			[document.documentElement, ...document.querySelectorAll('dialog, dialog *')]
				.filter((node) => node.scrollWidth > node.clientWidth && node.clientWidth > 0)
				.map((node) => node.outerHTML.slice(0, 80))
		);
		expect(sideways, 'no sideways scroll').toEqual([]);
	});
}
