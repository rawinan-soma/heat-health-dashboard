import { defineConfig, devices } from '@playwright/test';
import {
	E2E_DATABASE_PATH,
	E2E_IMAGE_DIR,
	E2E_PORT,
	E2E_URL,
	EXPIRED_DATABASE_PATH,
	EXPIRED_IMAGE_DIR,
	EXPIRED_PORT,
	EXPIRED_URL,
	FETCHED_DATABASE_PATH,
	FETCHED_NOW,
	FETCHED_PORT,
	FETCHED_URL,
	FULL_DATABASE_PATH,
	FULL_PORT,
	FULL_URL,
	GAP_DATABASE_PATH,
	GAP_PORT,
	GAP_URL,
	IMAGE_DIR,
	NEXT_MORNING_NOW,
	NEXT_MORNING_PORT,
	NEXT_MORNING_URL,
	REGIONS_DATABASE_PATH,
	REGIONS_PORT,
	REGIONS_URL,
	SHORT_DAYS_DATABASE_PATH,
	SHORT_DAYS_PORT,
	SHORT_DAYS_URL,
	SITE_URL,
	STALE_DATABASE_PATH,
	STALE_IMAGE_DIR,
	STALE_PORT,
	STALE_URL,
	TREND_DATABASE_PATH,
	TREND_PORT,
	TREND_URL
} from './tests/e2e/database.ts';

const CI = Boolean(process.env.CI);

export default defineConfig({
	testDir: 'tests',
	forbidOnly: CI,
	retries: 0,
	reporter: CI ? [['list'], ['github']] : 'list',
	use: {
		baseURL: E2E_URL,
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
	// fills with the TMD fetch entry, and the Dashboard Image the global setup makes from its render
	// page; the third serves a database whose only fetch has expired; the fourth serves one with no
	// values for yesterday, without an image folder; the fifth serves a database fetched on several
	// days, for the trend; the sixth serves the full page the quality gates measure; the seventh
	// serves the fetched database again the next morning, when the trend has its first day; the
	// eighth serves a database fetched again after its Dashboard Image was made; the ninth serves
	// days that lack hours; the tenth serves a different level in each Region. The first, third and
	// eighth read an image folder too.
	webServer: [
		{
			command: `rm -rf .e2e && mkdir .e2e && pnpm build && node build`,
			url: `${E2E_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(E2E_PORT),
				DATABASE_PATH: E2E_DATABASE_PATH,
				DASHBOARD_IMAGE_DIR: E2E_IMAGE_DIR,
				SITE_URL
			},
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
				FIXED_NOW: FETCHED_NOW.toISOString(),
				DASHBOARD_IMAGE_DIR: EXPIRED_IMAGE_DIR,
				SITE_URL
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${GAP_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(GAP_PORT),
				DATABASE_PATH: GAP_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString()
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
		},
		{
			command: 'node build',
			url: `${STALE_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(STALE_PORT),
				DATABASE_PATH: STALE_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString(),
				DASHBOARD_IMAGE_DIR: STALE_IMAGE_DIR,
				SITE_URL
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${SHORT_DAYS_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(SHORT_DAYS_PORT),
				DATABASE_PATH: SHORT_DAYS_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString(),
				SITE_URL
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		},
		{
			command: 'node build',
			url: `${REGIONS_URL}/`,
			env: {
				HOST: '127.0.0.1',
				PORT: String(REGIONS_PORT),
				DATABASE_PATH: REGIONS_DATABASE_PATH,
				FIXED_NOW: FETCHED_NOW.toISOString()
			},
			timeout: 60_000,
			stdout: 'ignore',
			stderr: 'pipe'
		}
	]
});
