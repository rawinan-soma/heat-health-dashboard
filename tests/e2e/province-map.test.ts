import { expect, test, type Page } from '@playwright/test';
import { FETCHED_NOW, FETCHED_URL } from './database.ts';
import { pointInsideProvince } from './province-point.ts';
import { expectedProvinces, expectedTooltip, legendColour } from './scenario.ts';

test.use({ baseURL: FETCHED_URL });

async function pointInside(page: Page, provCode: string) {
	const point = await pointInsideProvince(page, provCode);
	expect(point, `a point inside province ${provCode}`).not.toBeNull();
	return point!;
}

test('colours each Province by its Risk Level, with the legend colour of that level', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('svg path[data-prov-code]')).toHaveCount(77);
	await expect(page.getByRole('alert')).toHaveCount(0);

	for (const [provCode, expected] of Object.entries(expectedProvinces)) {
		const path = page.locator(`path[data-prov-code="${provCode}"]`);
		await expect(path, expected.name).toHaveAttribute('data-level', expected.level);
		await expect(path, expected.name).toHaveCSS('fill', await legendColour(page, expected.level));
	}
});

test('names the six legend entries, with the ranges of the four levels', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('list', { name: 'ระดับความเสี่ยง' }).getByRole('listitem')).toHaveText([
		'อันตรายมาก ≥ 52.0 °C',
		'อันตราย 42.0–51.9 °C',
		'เตือนภัย 33.0–41.9 °C',
		'เฝ้าระวัง 27.0–32.9 °C',
		'ปกติ < 27.0 °C',
		'ไม่มีข้อมูล'
	]);
});

test('shows a Province’s name, Heat Index, level and highest temperature in the tooltip', async ({
	page
}) => {
	await page.goto('/');
	for (const [provCode, expected] of Object.entries(expectedProvinces)) {
		const { x, y } = await pointInside(page, provCode);
		await page.mouse.click(x, y);
		await expect(page.getByRole('tooltip'), expected.name).toHaveText(expectedTooltip(provCode), {
			useInnerText: true
		});
	}
});

test('/health answers 200 after the fetch, with the set time and one Province without data', async ({
	request
}) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(200);
	expect(await response.json()).toEqual({
		status: 'ok',
		problems: [],
		fetchedAt: FETCHED_NOW.toISOString(),
		missingProvinces: 1
	});
});
