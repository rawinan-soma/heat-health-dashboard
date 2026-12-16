import { expect, test } from '@playwright/test';
import { APP_TABLES, appTablesIn } from '../../src/lib/server/testing/tables.ts';
import { E2E_DATABASE_PATH } from './database.ts';
import { expectNoForecastPage } from './no-forecast.ts';

test('the page warns at the top that fetching failed, and every Province is grey', async ({
	page
}) => {
	await expectNoForecastPage(page, null);
});

test('/health is unavailable while nothing has been fetched', async ({ request }) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(503);
	expect(await response.json()).toEqual({
		status: 'unavailable',
		problems: ['no-forecast', 'no-data-time', 'missing-provinces'],
		dataTime: null,
		missingProvinces: 77
	});
});

test('the web server created the tables when it started', () => {
	expect(appTablesIn(E2E_DATABASE_PATH)).toEqual(APP_TABLES);
});
