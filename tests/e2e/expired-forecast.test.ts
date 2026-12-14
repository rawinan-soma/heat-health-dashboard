import { expect, test } from '@playwright/test';
import { EXPIRED_URL } from './database.ts';
import { expectNoForecastPage } from './no-forecast.ts';

test.use({ baseURL: EXPIRED_URL });

test('a Forecast Set older than 24 hours is not shown: the banner is up and every Province is grey', async ({
	page
}) => {
	await expectNoForecastPage(page);
});

test('/health is unavailable once the only Forecast Set has expired', async ({ request }) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(503);
	expect(await response.json()).toMatchObject({
		status: 'unavailable',
		problems: ['no-forecast', 'missing-provinces'],
		fetchedAt: null
	});
});
