import { expect, test } from '@playwright/test';
import { FULL_URL } from '../e2e/database.ts';
import { JS_BUDGET, loadWeighed, PAGE_BUDGET } from './measure.ts';

test.use({ baseURL: FULL_URL });

for (const viewport of [
	{ width: 1280, height: 900 },
	{ width: 360, height: 800 }
]) {
	test(`the page loads at most ${JS_BUDGET / 1000} KB of JavaScript and ${PAGE_BUDGET / 1000} KB in all, gzip, at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		const weight = await loadWeighed(page);
		console.log(
			`page weight at ${viewport.width} px, gzip bytes: JavaScript ${weight.javaScript}, page ${weight.page}\n` +
				weight.loaded.map((item) => `  ${item.type} ${item.url} ${item.gzipBytes}`).join('\n')
		);
		expect(weight.loaded.map((item) => item.type)).toEqual(
			expect.arrayContaining(['document', 'script', 'stylesheet', 'font'])
		);
		expect.soft(weight.javaScript, 'JavaScript, gzip bytes').toBeLessThanOrEqual(JS_BUDGET);
		expect(weight.page, 'the whole page, gzip bytes').toBeLessThanOrEqual(PAGE_BUDGET);
	});
}
