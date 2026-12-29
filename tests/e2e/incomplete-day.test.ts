import { expect, test } from '@playwright/test';
import { axeViolations } from '../gates/measure.ts';
import { SHORT_DAYS_URL } from './database.ts';
import { pageSections } from './page-layout.ts';
import { pointInsideProvince } from './province-point.ts';
import { expectedShortDays, legendColour, todayCards } from './scenario.ts';

test.use({ baseURL: SHORT_DAYS_URL });

test('the trend notes that tomorrow is covered to 11:00 and that the day after is WeatherAPI’s, on the page and the Dashboard Image', async ({
	page
}) => {
	for (const path of ['/', '/dashboard-image']) {
		await page.goto(path);
		const { trend } = pageSections(page);
		await expect(trend.getByRole('paragraph').locator('span')).toHaveText(expectedShortDays.notes);
		expect(await axeViolations(page)).toEqual([]);
	}
});

test('the Outlook has a point for each of its days', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('text.value.outlook')).toHaveText(expectedShortDays.outlook);
	await expect(page.locator('circle[data-source="outlook"]')).toHaveCount(3);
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

test('the Province without data stays out of the cards and the Province Ranking', async ({
	page
}) => {
	await page.goto('/');
	expect(await todayCards(page)).toEqual(expectedShortDays.today);
	await expect(pageSections(page).ranking.locator('tbody tr')).toHaveText(
		expectedShortDays.ranking,
		{ useInnerText: true }
	);
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('/health counts the Province whose day lacks an hour as missing', async ({ request }) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(200);
	expect(await response.json()).toEqual({
		status: 'ok',
		problems: [],
		dataTime: '2026-12-12T23:00:00.000Z',
		missingProvinces: 1
	});
});
