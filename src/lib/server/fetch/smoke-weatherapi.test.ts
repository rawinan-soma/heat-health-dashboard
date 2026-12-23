import { afterEach, describe, expect, it } from 'vitest';
import {
	FAKE_WEATHERAPI_KEY,
	startFakeWeatherApi,
	type FakeWeatherApi,
	type RespondWeatherApi
} from '../testing/fake-weatherapi.ts';
import { runNode } from '../testing/spawn.ts';

const now = new Date('2026-12-16T05:00:00Z');
let fake: FakeWeatherApi | undefined;
afterEach(() => fake?.close());

async function smoke(options: { respond?: RespondWeatherApi; key?: string } = {}) {
	const { respond, key = FAKE_WEATHERAPI_KEY } = options;
	fake = await startFakeWeatherApi({ now: () => now, respond });
	const result = await runNode(['src/lib/server/fetch/smoke-weatherapi.ts'], {
		WEATHERAPI_KEY: key,
		WEATHERAPI_BASE_URL: fake.baseUrl,
		FIXED_NOW: now.toISOString()
	});
	return { ...result, requests: fake.requests };
}

describe('WeatherAPI smoke test entry', () => {
	it('shows the days, the hours of the day after tomorrow and its hottest, with one request', async () => {
		const { status, stdout, stderr, requests } = await smoke();
		expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
		expect(requests).toHaveLength(1);
		expect(stdout.split('\n')).toEqual([
			expect.stringMatching(/^smoke: point \d{4} \(.+\): 3 days, 24 hours of 2026-12-18$/),
			'smoke: hottest hour, 18 ธ.ค. 2569 15:00 น.: 32.5 °C, 54%, Heat Index 36.4 °C',
			'smoke: 10:00 to 18:00 is complete',
			'smoke: ok',
			''
		]);
	});

	it.each<[string, string, Parameters<typeof smoke>[0]]>([
		[
			'an hour missing from 10:00 to 18:00',
			'2026-12-18 lacks an hour from 10:00 to 18:00',
			{ respond: () => ({ kind: 'sample', hours: (time) => time !== '2026-12-18 14:00' }) }
		],
		[
			'no day after tomorrow',
			'WeatherAPI has no hour of 2026-12-18',
			{ respond: () => ({ kind: 'sample', hours: (time) => time < '2026-12-18' }) }
		],
		['a refused key', 'HTTP 401, code 2006', { key: 'a-wrong-key' }],
		['no key', 'WEATHERAPI_KEY is not set', { key: '' }],
		[
			'an error that echoes the key',
			'HTTP 400, code 1006',
			{
				respond: () => ({
					kind: 'error',
					status: 400,
					code: 1006,
					message: `key ${FAKE_WEATHERAPI_KEY}`
				})
			}
		]
	])('exits 1 with the reason on %s, and never prints the key', async (_, reason, options) => {
		const { status, stdout, stderr } = await smoke(options);
		expect(status).toBe(1);
		expect(stdout).toContain(`smoke: FAILED, ${reason}`);
		expect(stdout + stderr).not.toContain(FAKE_WEATHERAPI_KEY);
		expect(stdout + stderr).not.toContain('a-wrong-key');
	});
});
