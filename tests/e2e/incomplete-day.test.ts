import { expect, test } from '@playwright/test';
import { FETCH_AT, SHORT_DAYS_URL } from './database.ts';
import { pointInsideProvince } from './province-point.ts';
import { expectedShortDays, legendColour } from './scenario.ts';

test.use({ baseURL: SHORT_DAYS_URL });

test('the second forecast card reads no data while its day has data only to 07:00', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('.forecast li')).toHaveText(expectedShortDays.forecast, {
		useInnerText: true
	});
	const lastOutlookDay = page.locator('text.value.outlook').last();
	await expect(lastOutlookDay).toHaveText('—');
	await expect(page.locator('circle[data-source="outlook"]')).toHaveCount(2);
});

test('a Province whose day lacks 18:00 has no data, and one that lacks only morning hours keeps its value', async ({
	page
}) => {
	await page.goto('/');
	for (const [provCode, level] of Object.entries(expectedShortDays.levels)) {
		const path = page.locator(`path[data-prov-code="${provCode}"]`);
		await expect(path).toHaveAttribute('data-level', level);
		await expect(path).toHaveCSS('fill', await legendColour(page, level));
	}
	for (const [provCode, tooltip] of Object.entries(expectedShortDays.tooltips)) {
		const point = await pointInsideProvince(page, provCode);
		await page.mouse.click(point!.x, point!.y);
		await expect(page.getByRole('tooltip')).toHaveText(tooltip, { useInnerText: true });
	}
});

test('the Province without data stays out of the national means and the dangerous-Province lists', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('[data-card="max-temp"]')).toHaveText(expectedShortDays.maxTemp, {
		useInnerText: true
	});
	await expect(page.locator('[data-card="heat-index"]')).toHaveText(expectedShortDays.heatIndex, {
		useInnerText: true
	});
	const lists = page.getByRole('region', { name: 'จังหวัดระดับอันตรายมากและอันตราย' });
	await expect(lists.locator('h3, button')).toHaveText(expectedShortDays.dangerous, {
		useInnerText: true
	});
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('/health counts the Province whose day lacks an hour as missing', async ({ request }) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(200);
	expect(await response.json()).toEqual({
		status: 'ok',
		problems: [],
		fetchedAt: FETCH_AT.toISOString(),
		missingProvinces: 1
	});
});
