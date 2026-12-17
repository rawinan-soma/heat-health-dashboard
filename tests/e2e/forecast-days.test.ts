import { expect, test } from '@playwright/test';
import { runNode } from '../../src/lib/server/testing/spawn.ts';

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'no browser takes part, so one project runs it'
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
