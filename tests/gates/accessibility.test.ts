import { expect, test, type Page } from '@playwright/test';
import { EXPIRED_URL, FETCHED_URL, FULL_URL } from '../e2e/database.ts';
import { tabToProvince } from '../e2e/keyboard.ts';
import {
	everyProvinceButton,
	everyProvinceDialog,
	infoButton,
	regionSelect
} from '../e2e/page-layout.ts';
import { axeViolations } from './measure.ts';

/** Loads `url` and waits until the page has hydrated, so the keyboard works. */
async function open(page: Page, url: string) {
	await page.goto(url, { waitUntil: 'networkidle' });
}

/** Tabs to a Province's button in the Province Ranking and pins it with Enter (#21). */
async function pinFromRanking(page: Page, provCode: string) {
	expect(await tabToProvince(page, provCode), `Tab reaches the button of ${provCode}`).toBe(true);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('tooltip')).toHaveAttribute('data-pinned', 'true');
}

const states: { name: string; url: string; act?: (page: Page) => Promise<void> }[] = [
	{ name: 'with one Province at each Risk Level and one without data', url: FETCHED_URL },
	{ name: 'with all 77 Points and five days of trend', url: FULL_URL },
	{
		name: 'with a Province pinned from the ranking by the keyboard',
		url: FETCHED_URL,
		act: (page) => pinFromRanking(page, '20')
	},
	{
		name: 'with the dialog of every Province open and one of them pinned',
		url: FETCHED_URL,
		act: async (page) => {
			await pinFromRanking(page, '20');
			await everyProvinceButton(page).press('Enter');
			await expect(everyProvinceDialog(page)).toBeVisible();
		}
	},
	...['ค่าของแต่ละจังหวัดมาจากไหน', 'จำนวนจังหวัดระดับอันตรายมาก', 'แนวโน้มและการคาดการณ์'].map((about) => ({
		name: `with the explanation of "${about}" open`,
		url: FETCHED_URL,
		act: async (page: Page) => {
			await infoButton(page, about).press('Enter');
			await expect(page.getByRole('dialog')).toBeVisible();
		}
	})),
	{
		name: 'with the map zoomed to a Region and a Province in it pinned',
		url: FETCHED_URL,
		act: async (page) => {
			await pinFromRanking(page, '20');
			await regionSelect(page).selectOption({ label: 'ตะวันออก' });
			await expect(page.getByRole('tooltip')).toHaveAttribute('data-pinned', 'true');
		}
	},
	// '/' is the default server's empty database, as on a first deploy.
	{ name: 'with the fetch-failed banner on an empty database', url: '/' },
	{ name: 'with the fetch-failed banner once every Point expired', url: EXPIRED_URL }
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
