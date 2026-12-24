import { expect, test } from '@playwright/test';
import { runNode } from '../../src/lib/server/testing/spawn.ts';
import { FETCHED_DATABASE_PATH, FETCHED_NOW, FEWER_DAYS_PORT } from './database.ts';
import { layoutBoxes, layoutProblems, pageSections } from './page-layout.ts';
import { startServer } from './server.ts';

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'these tests start their own servers, so one project runs them'
);

test('the web server does not start with FORECAST_DAYS above 2, and says why', async () => {
	const server = await runNode(['build'], {
		HOST: '127.0.0.1',
		PORT: '0',
		DATABASE_PATH: test.info().outputPath('never-used.db'),
		FORECAST_DAYS: '3'
	});
	expect(server.status).not.toBe(0);
	expect(server.stderr).toContain(
		'FORECAST_DAYS must be a whole number of days from 0 to 2, got 3'
	);
});

test('the layout has no hole with FORECAST_DAYS 0 or 1', async ({ page }) => {
	for (const days of [0, 1]) {
		const server = await startServer({
			PORT: String(FEWER_DAYS_PORT),
			DATABASE_PATH: FETCHED_DATABASE_PATH,
			FIXED_NOW: FETCHED_NOW.toISOString(),
			FORECAST_DAYS: String(days)
		});
		try {
			for (const width of [360, 900, 1280]) {
				await page.setViewportSize({ width, height: 900 });
				await page.goto(`http://127.0.0.1:${FEWER_DAYS_PORT}/`);
				expect(
					layoutProblems(await layoutBoxes(page), width, days),
					`${days} days at ${width} px`
				).toEqual([]);
			}
			await expect(pageSections(page).forecast.getByRole('listitem')).toHaveCount(days);
		} finally {
			await server.stop();
		}
	}
});
