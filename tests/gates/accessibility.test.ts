import { expect, test, type Page } from '@playwright/test';
import { EXPIRED_URL, FETCHED_URL, FULL_URL } from '../e2e/database.ts';
import { axeViolations } from './measure.ts';

/** Loads `url` and waits until the page has hydrated, so the keyboard works. */
async function open(page: Page, url: string) {
	await page.goto(url, { waitUntil: 'networkidle' });
}

/** Tabs to a Province's button in the dangerous-Province list and pins it with Enter (#21). */
async function pinFromList(page: Page, provCode: string) {
	const focused = () =>
		page.evaluate(() => document.activeElement?.getAttribute('data-prov-code') ?? null);
	for (let presses = 0; (await focused()) !== provCode; presses++) {
		expect(presses, `Tab reaches the button of ${provCode}`).toBeLessThan(20);
		await page.keyboard.press('Tab');
	}
	await page.keyboard.press('Enter');
	await expect(page.getByRole('tooltip')).toHaveAttribute('data-pinned', 'true');
}

const states: { name: string; url: string; act?: (page: Page) => Promise<void> }[] = [
	{ name: 'with one Province at each Risk Level and one without data', url: FETCHED_URL },
	{ name: 'with all 126 Points and five days of trend', url: FULL_URL },
	{
		name: 'with a Province pinned from the list by the keyboard',
		url: FETCHED_URL,
		act: (page) => pinFromList(page, '20')
	},
	// '/' is the default server's empty database, as on a first deploy.
	{ name: 'with the fetch-failed banner on an empty database', url: '/' },
	{ name: 'with the fetch-failed banner once the only set expired', url: EXPIRED_URL }
];

for (const viewport of [
	{ width: 1280, height: 900 },
	{ width: 360, height: 800 }
]) {
	for (const state of states) {
		test(`axe finds no WCAG 2.2 AA violation ${state.name}, at ${viewport.width} px`, async ({
			page
		}) => {
			await page.setViewportSize(viewport);
			await open(page, state.url);
			await state.act?.(page);
			expect(await axeViolations(page)).toEqual([]);
		});
	}
}
