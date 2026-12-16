import { expect, test } from '@playwright/test';
import { STALE_URL } from './database.ts';
import { pointInsideProvince } from './province-point.ts';
import { expectedStale, KEPT_PROVINCES } from './scenario.ts';

test.use({ baseURL: STALE_URL });

test('3 Provinces whose fetch failed keep their last values, under the time of the newer data', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.getByText('ข้อมูลล่าสุด:')).toHaveText('ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:00 น.');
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
