import { expect, test } from '@playwright/test';
import { EXPIRED_URL } from './database.ts';
import { expectNoForecastPage } from './no-forecast.ts';

test.use({ baseURL: EXPIRED_URL });

test('no value older than 24 hours is shown: the banner is up, every Province is grey, and the page says when its data was last fetched', async ({
	page
}) => {
	await expectNoForecastPage(page, 'ข้อมูล ณ วันที่ 12 ธ.ค. 2569 เวลา 06.00 น.');
});

test('/health is unavailable once every Point has expired', async ({ request }) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(503);
	expect(await response.json()).toEqual({
		status: 'unavailable',
		problems: ['no-forecast', 'stale', 'missing-provinces'],
		dataTime: '2026-12-11T23:00:00.000Z',
		missingProvinces: 77
	});
});
