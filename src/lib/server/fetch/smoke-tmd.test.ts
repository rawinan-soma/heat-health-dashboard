import { afterEach, describe, expect, it } from 'vitest';
import {
	FAKE_TMD_TOKEN,
	startFakeTmd,
	type FakeTmd,
	type FakeTmdRange,
	type RespondTmd
} from '../testing/fake-tmd.ts';
import { runNode } from '../testing/spawn.ts';

const now = new Date('2026-12-16T05:00:00Z');
let fake: FakeTmd | undefined;
afterEach(() => fake?.close());

async function smoke(options: { respond?: RespondTmd; range?: FakeTmdRange; token?: string } = {}) {
	const { respond, range, token = FAKE_TMD_TOKEN } = options;
	fake = await startFakeTmd({ now: () => now, respond, range });
	const result = await runNode(['src/lib/server/fetch/smoke-tmd.ts'], {
		TMD_NWP_TOKEN: token,
		TMD_BASE_URL: fake.baseUrl,
		FIXED_NOW: now.toISOString()
	});
	return { ...result, requests: fake.requests };
}

describe('TMD smoke test entry', () => {
	it('shows the available range, sample values and Heat Index of one Point', async () => {
		const { status, stdout, stderr } = await smoke();
		expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
		expect(stdout.split('\n')).toEqual([
			'smoke: TMD has 16 ธ.ค. 2569 08:00 น. to 19 ธ.ค. 2569 07:00 น.',
			expect.stringMatching(/^smoke: point \d{4} \(.+\), 48 hours from 2026-12-16: 40 hours$/),
			expect.stringMatching(/^smoke: point \d{4} \(.+\), 24 hours from 2026-12-18: 24 hours$/),
			'smoke: hottest of 16 hours, 16 ธ.ค. 2569 16:00 น.: 33.44 °C, 53.13%, Heat Index 38.2 °C',
			'smoke: hottest of 24 hours, 17 ธ.ค. 2569 14:00 น.: 32.57 °C, 56.29%, Heat Index 37.2 °C',
			'smoke: hottest of 24 hours, 18 ธ.ค. 2569 11:00 น.: 32.2 °C, 59.37%, Heat Index 37.3 °C',
			'smoke: ok',
			''
		]);
	});

	it('passes on the days TMD has when the range ends early', async () => {
		const range = { min: '2026-12-16T08:00:00+07:00', max: '2026-12-16T20:00:00+07:00' };
		const { status, stdout, requests } = await smoke({ range });
		expect(status).toBe(0);
		expect(requests).toHaveLength(2);
		expect(stdout).toContain('24 hours from 2026-12-16: 13 hours');
	});

	it('passes when the last hours of the range come with "data":[], counting the hours with values', async () => {
		const range = { min: '2026-12-15T14:00:00+07:00', max: '2026-12-18T13:00:00+07:00' };
		const empty = (time: string) => time >= '2026-12-18T12';
		const { status, stdout } = await smoke({ range, respond: () => ({ kind: 'sample', empty }) });
		expect(status).toBe(0);
		expect(stdout).toContain('48 hours from 2026-12-16: 48 hours');
		expect(stdout).toContain('24 hours from 2026-12-18: 12 hours');
		expect(stdout).toContain('smoke: ok');
	});

	it('stops before any request without a token', async () => {
		const { status, stderr, requests } = await smoke({ token: '' });
		expect(status).toBe(1);
		expect(stderr).toContain('TMD_NWP_TOKEN is not set');
		expect(requests).toEqual([]);
	});

	it('stops after one request with a wrong token, which it never prints', async () => {
		const { status, stdout, stderr, requests } = await smoke({ token: 'a-wrong-token' });
		expect(status).toBe(1);
		expect(stdout).toContain('smoke: FAILED, available range: HTTP 401: the token is wrong');
		expect(stdout + stderr).not.toContain('a-wrong-token');
		expect(requests).toHaveLength(1);
	});

	it.each<[string, string, Parameters<typeof smoke>[0]]>([
		[
			'a refused request inside the range',
			'48 hours from 2026-12-16: HTTP 422',
			{
				respond: ({ endpoint }) =>
					endpoint === 'range'
						? { kind: 'sample' }
						: { kind: 'error', status: 422, message: `token ${FAKE_TMD_TOKEN}` }
			}
		],
		[
			'a range without today',
			'TMD has nothing for today or the next two days',
			{ range: { min: '2026-12-10T08:00:00+07:00', max: '2026-12-13T07:00:00+07:00' } }
		],
		[
			'no hours at all',
			'TMD sent no hours',
			{ range: { min: '2026-12-16T09:30:00+07:00', max: '2026-12-16T09:45:00+07:00' } }
		]
	])('exits 1 with the reason on %s, and never prints the token', async (_, reason, options) => {
		const { status, stdout, stderr } = await smoke(options);
		expect(status).toBe(1);
		expect(stdout).toContain(`smoke: FAILED, ${reason}`);
		expect(stdout + stderr).not.toContain(FAKE_TMD_TOKEN);
	});
});
