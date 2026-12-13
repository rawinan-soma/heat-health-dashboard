import { defineConfig, devices } from '@playwright/test';
import {
	E2E_DATABASE_PATH,
	EXPIRED_DATABASE_PATH,
	EXPIRED_PORT,
	EXPIRED_URL,
	FETCHED_DATABASE_PATH,
	FETCHED_NOW,
	FETCHED_PORT,
	FETCHED_URL
} from './tests/e2e/database.ts';

const PORT = 4173;
const CI = Boolean(process.env.CI);

export default defineConfig({
	testDir: 'tests/e2e',
	forbidOnly: CI,
	retries: 0,
	reporter: CI ? [['list'], ['github']] : 'list',
	use: {
		baseURL: `http://127.0.0.1:${PORT}`,
		locale: 'th-TH',
		timezoneId: 'Asia/Bangkok',
		trace: 'retain-on-failure'
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit-iphone', use: { ...devices['iPhone 15'] } }
	],
	globalSetup: './tests/e2e/global-setup.ts',
	// Playwright starts these in order, before the global setup. The first builds the app and serves
	// an empty database, as on its first deploy; the second serves the database the global setup
	// fills with the fetch entry; the third serves a database whose only fetch has expired.
	webServer: [
		{
			command: `rm -rf .e2e && mkdir .e2e && pnpm build && node build`,
			url: `http://127.0.0.1:${PORT}/`,
			env: { HOST: '127.0.0.1', PORT: String(PORT), DATABASE_PATH: E2E_DATABASE_PATH },
			timeout: 300_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${FETCHED_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(FETCHED_PORT),
				DATABASE_PATH: FETCHED_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString()
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${EXPIRED_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(EXPIRED_PORT),
				DATABASE_PATH: EXPIRED_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString()
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		}
	]
});
