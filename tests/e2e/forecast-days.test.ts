import { expect, test } from '@playwright/test';
import { runNode } from '../../src/lib/server/testing/spawn.ts';
import { FETCHED_NOW, FEWER_DAYS_PORT, SHORT_DAYS_DATABASE_PATH } from './database.ts';
import { expectedTrendTexts } from './expected-explanations.ts';
import { infoButton, layoutBoxes, layoutProblems, pageSections } from './page-layout.ts';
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

for (const { days, notes } of [
	{ days: 0, notes: [] },
	{ days: 1, notes: ['14 ธ.ค.: ข้อมูลถึง 11.00 น.'] }
]) {
	test(`with FORECAST_DAYS ${days} the trend and its explanation end with the last day shown, and the layout has no hole`, async ({
		page
	}) => {
		const server = await startServer({
			PORT: String(FEWER_DAYS_PORT),
			DATABASE_PATH: SHORT_DAYS_DATABASE_PATH,
			FIXED_NOW: FETCHED_NOW.toISOString(),
			FORECAST_DAYS: String(days)
		});
		try {
			for (const width of [360, 900, 1280]) {
				await page.setViewportSize({ width, height: 900 });
				await page.goto(`http://127.0.0.1:${FEWER_DAYS_PORT}/`, { waitUntil: 'networkidle' });
				expect(layoutProblems(await layoutBoxes(page), width), `${width} px`).toEqual([]);
			}
			const { trend } = pageSections(page);
			await expect(trend.locator('text.day.outlook')).toHaveCount(1 + days);
			await expect(trend.getByRole('paragraph').locator('span')).toHaveText(notes);

			await infoButton(page, 'แนวโน้มและการคาดการณ์').click();
			await expect(page.getByRole('dialog').getByRole('paragraph')).toHaveText(
				expectedTrendTexts[days]
			);
		} finally {
			await server.stop();
		}
	});
}
