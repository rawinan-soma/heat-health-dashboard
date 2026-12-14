import { afterEach, describe, expect, it } from 'vitest';
import {
	FAKE_WEATHERAPI_KEY,
	QUOTA_EXCEEDED,
	startFakeWeatherApi,
	type FakeWeatherApi,
	type Respond
} from '../testing/fake-weatherapi.ts';
import { runNode } from '../testing/spawn.ts';

const now = new Date('2026-12-13T05:00:00Z');
let fake: FakeWeatherApi | undefined;
afterEach(() => fake?.close());

async function smoke(respond?: Respond, env: Record<string, string> = {}) {
	fake = await startFakeWeatherApi({ now: () => now, respond });
	const result = await runNode(['src/lib/server/fetch/smoke.ts'], {
		WEATHERAPI_KEY: FAKE_WEATHERAPI_KEY,
		WEATHERAPI_BASE_URL: fake.baseUrl,
		FIXED_NOW: now.toISOString(),
		...env
	});
	return { ...result, requests: fake.requests };
}

describe('smoke fetch entry', () => {
	it("asks one Point's forecast and yesterday's history and reports both", async () => {
		const result = await smoke();
		expect(result.status).toBe(0);
		expect(result.stderr).toBe('');
		expect(
			result.requests.map(({ path, days, date, keyAccepted }) => ({
				path,
				days,
				date,
				keyAccepted
			}))
		).toEqual([
			{ path: '/forecast.json', days: 3, date: null, keyAccepted: true },
			{ path: '/history.json', days: NaN, date: '2026-12-12', keyAccepted: true }
		]);
		expect(result.stdout).toMatch(
			/^smoke: point \d{4} \(.+\), forecast of 3 days: \d+ hours\nsmoke: point \d{4} \(.+\), history of 2026-12-12: 24 hours\nsmoke: ok\n$/
		);
	});

	it('exits 1 on an error answer and never prints the key or a request URL', async () => {
		const result = await smoke(() => QUOTA_EXCEEDED);
		expect(result.status).toBe(1);
		expect(result.stdout).toContain('HTTP 403 code 2007');
		expect(result.stdout).toMatch(/smoke: FAILED\n$/);
		expect(result.stdout + result.stderr).not.toContain(FAKE_WEATHERAPI_KEY);
		expect(result.stdout + result.stderr).not.toContain('key=');
	});

	it('stops before any request without a key', async () => {
		const result = await smoke(undefined, { WEATHERAPI_KEY: '' });
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('WEATHERAPI_KEY is not set');
		expect(result.requests).toEqual([]);
	});
});
