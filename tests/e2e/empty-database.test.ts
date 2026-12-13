import Database from 'better-sqlite3';
import { expect, test } from '@playwright/test';
import { E2E_DATABASE_PATH } from './database.ts';

test('the page warns at the top that there is no data', async ({ page }) => {
	await page.goto('/');
	const banner = page.getByRole('alert');
	await expect(banner).toHaveText('ไม่มีข้อมูลดัชนีความร้อนในขณะนี้');
	const bannerBox = await banner.boundingBox();
	const headingBox = await page.getByRole('heading', { level: 1 }).boundingBox();
	expect(bannerBox!.y).toBeLessThan(headingBox!.y);
});

test('/health is unavailable while there is no forecast set', async ({ request }) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(503);
	expect(await response.json()).toEqual({ status: 'no-forecast' });
});

test('the web server created the tables when it started', () => {
	const sqlite = new Database(E2E_DATABASE_PATH, { readonly: true, fileMustExist: true });
	const tables = sqlite
		.prepare(
			"select name from sqlite_master where type = 'table' and name in ('forecast_hour', 'history_hour', 'fetch_run') order by name"
		)
		.pluck()
		.all();
	sqlite.close();
	expect(tables).toEqual(['fetch_run', 'forecast_hour', 'history_hour']);
});
