import type { Page } from '@playwright/test';

/**
 * Presses Tab until the dangerous-Province list's button of `provCode` has the focus, at most
 * `maxPresses` times. Returns whether it got there.
 */
export async function tabToProvince(page: Page, provCode: string, maxPresses = 20) {
	const focused = () =>
		page.evaluate(() => document.activeElement?.getAttribute('data-prov-code') ?? null);
	for (let presses = 0; presses < maxPresses; presses++) {
		if ((await focused()) === provCode) return true;
		await page.keyboard.press('Tab');
	}
	return (await focused()) === provCode;
}
