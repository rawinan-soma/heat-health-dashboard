import { defineConfig, devices } from '@playwright/test';
import {
	E2E_DATABASE_PATH,
	EXPIRED_DATABASE_PATH,
	EXPIRED_PORT,
	EXPIRED_URL,
	FETCHED_DATABASE_PATH,
	FETCHED_NOW,
	FETCHED_PORT,
	FETCHED_URL,
	FULL_DATABASE_PATH,
	FULL_PORT,
	FULL_URL,
	IMAGE_DIR,
	NEXT_MORNING_NOW,
	NEXT_MORNING_PORT,
	NEXT_MORNING_URL,
	SITE_URL,
	THREE_DAYS_PORT,
	THREE_DAYS_URL,
	TREND_DATABASE_PATH,
	TREND_PORT,
	TREND_URL
} from './tests/e2e/database.ts';

const PORT = 4173;
const CI = Boolean(process.env.CI);

export default defineConfig({
	testDir: 'tests',
	forbidOnly: CI,
	retries: 0,
	reporter: CI ? [['list'], ['github']] : 'list',
	use: {
		baseURL: `http://127.0.0.1:${PORT}`,
		locale: 'th-TH',
		timezoneId: 'Asia/Bangkok',
		trace: 'retain-on-failure'
	},
	// `pnpm test:e2e` runs the three browser projects and `pnpm test:gates` the quality gates of
	// #24, on their own so that no other test competes with the render-time measure.
	projects: [
		{ name: 'chromium', testDir: 'tests/e2e', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', testDir: 'tests/e2e', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit-iphone', testDir: 'tests/e2e', use: { ...devices['iPhone 15'] } },
		{ name: 'gates', testDir: 'tests/gates', use: { ...devices['Desktop Chrome'] } }
	],
	globalSetup: './tests/e2e/global-setup.ts',
	// Playwright starts these in order, before the global setup. The first builds the app and serves
	// an empty database, as on its first deploy; the second serves the database the global setup
	// fills with the fetch entry; the third serves a database whose only fetch has expired; the
	// second also serves the Dashboard Image the global setup makes from its render page; the
	// fourth serves the fetched database again with three forecast days configured; the fifth serves
	// a database fetched on several days, for the trend; the sixth serves the full page the quality
	// gates measure; the seventh serves the fetched database again the next morning, when yesterday
	// has no history but the set has not expired.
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
				FIXED_NOW: FETCHED_NOW.toISOString(),
				DASHBOARD_IMAGE_DIR: IMAGE_DIR,
				SITE_URL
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
		},
		{
			command: 'node build',
			url: `${THREE_DAYS_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(THREE_DAYS_PORT),
				DATABASE_PATH: FETCHED_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString(),
				FORECAST_DAYS: '3'
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${TREND_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(TREND_PORT),
				DATABASE_PATH: TREND_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString()
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${FULL_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(FULL_PORT),
				DATABASE_PATH: FULL_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString()
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${NEXT_MORNING_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(NEXT_MORNING_PORT),
				DATABASE_PATH: FETCHED_DATABASE_PATH,
				FIXED_NOW: NEXT_MORNING_NOW.toISOString()
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		}
	]
});
