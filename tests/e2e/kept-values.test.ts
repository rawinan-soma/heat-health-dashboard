import { expect, test } from '@playwright/test';
import { STALE_URL } from './database.ts';
import { dataTimeStamp } from './page-layout.ts';
import { pointInsideProvince } from './province-point.ts';
import { expectedNational, expectedStale, KEPT_PROVINCES } from './scenario.ts';

test.use({ baseURL: STALE_URL });

test('3 Provinces whose fetch failed keep their last values, under the time of the newer data', async ({
	page
}) => {
	await page.goto('/');
	await expect(dataTimeStamp(page)).toHaveText(expectedNational.stamp);
	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(page.locator('svg path[data-prov-code][data-level="no-data"]')).toHaveCount(0);
	const FETCHED_AGAIN = '65';
	for (const provCode of [...KEPT_PROVINCES, FETCHED_AGAIN]) {
		const point = await pointInsideProvince(page, provCode);
		await page.mouse.click(point!.x, point!.y);
		const values = provCode === FETCHED_AGAIN ? expectedStale.fetchedAgain : expectedStale.kept;
		await expect(page.getByRole('tooltip'), provCode).toContainText(values, {
			useInnerText: true
		});
	}
});
