import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadDashboard } from '../dashboard.ts';
import { hourlySlotAt } from '../bangkok-time.ts';
import { openDb } from '../db/client.ts';
import { healthOf } from '../health.ts';
import { FAKE_TMD_TOKEN, startFakeTmd, type FakeTmdAnswer } from '../testing/fake-tmd.ts';
import {
	FAKE_WEATHERAPI_KEY,
	startFakeWeatherApi,
	type FakeWeatherApiAnswer,
	type RespondWeatherApi
} from '../testing/fake-weatherapi.ts';
import { runFetchTmdEntry } from '../testing/fetch-tmd-entry.ts';
import { databaseOfWeatherApi, weatherApiRowsIn } from '../testing/old-database.ts';
import { runNode } from '../testing/spawn.ts';
import { tempDbPath } from '../testing/temp-db.ts';

/** 06:10 on 2026-12-16 in Asia/Bangkok. */
const now = new Date('2026-12-15T23:10:00Z');

const query = (path: string, sql: string) => {
	const sqlite = new Database(path, { readonly: true });
	try {
		return sqlite.prepare(sql).all();
	} finally {
		sqlite.close();
	}
};
const RUNS = 'SELECT attempt, status, slot_points FROM hourly_fetch_run';

describe('the TMD fetch entry', () => {
	it('fills an empty database with all 77 Points and exits 0', async () => {
		const databasePath = tempDbPath();
		const { results, requests, weatherApiRequests } = await runFetchTmdEntry({
			databasePath,
			now
		});
		expect(results).toEqual([
			{
				status: 0,
				stdout: expect.any(String),
				stderr: ''
			}
		]);
		expect(results[0].stdout.trim().split('\n').sort()).toEqual([
			'fetch: run 1 attempt 1 ok, 77 of 77 points, 77 fetched',
			'fetch: weatherapi run 1 attempt 1 ok, 77 of 77 points, 77 fetched'
		]);
		expect(requests).toBe(155);
		expect(weatherApiRequests).toBe(77);
		expect(query(databasePath, RUNS)).toEqual([{ attempt: 1, status: 'ok', slot_points: 77 }]);
		expect(
			query(databasePath, 'SELECT count(DISTINCT point_id) AS points FROM point_hour')
		).toEqual([{ points: 77 }]);
	});

	it('runs once when the timer and a manual run start together', async () => {
		const databasePath = tempDbPath();
		openDb(databasePath).$client.close();
		const { results, requests, weatherApiRequests } = await runFetchTmdEntry({
			databasePath,
			now,
			jobs: 2
		});
		expect(results.map((r) => r.status)).toEqual([0, 0]);
		expect(requests).toBe(155);
		expect(weatherApiRequests).toBe(77);
		expect(query(databasePath, RUNS)).toHaveLength(1);
		const output = results.map((r) => r.stdout).join('');
		expect(output.match(/^fetch: run 1 attempt 1 ok/gm)).toHaveLength(1);
		expect(output.match(/^fetch: no attempt for the slot /gm)).toHaveLength(1);
		expect(output.match(/^fetch: weatherapi no attempt for the slot /gm)).toHaveLength(1);
	});

	it.each<[string, number, FakeTmdAnswer]>([
		['a refused token', 1, { kind: 'error', status: 401, message: `token ${FAKE_TMD_TOKEN}` }],
		['a server error', 3, { kind: 'error', status: 500, message: `token ${FAKE_TMD_TOKEN}` }],
		['a body that echoes the token', 3, { kind: 'body', body: FAKE_TMD_TOKEN }]
	])('exits 1 on %s after %i attempts, and the token is nowhere', async (_, attempts, answer) => {
		const databasePath = tempDbPath();
		const { results } = await runFetchTmdEntry({ databasePath, now, respond: () => answer });
		const [{ status, stdout, stderr }] = results;
		expect(status).toBe(1);
		expect(query(databasePath, RUNS)).toHaveLength(attempts);
		expect(stdout).toContain('fetch: run 1 attempt 1 failed, 0 of 77 points');
		const stored = [databasePath, `${databasePath}-wal`]
			.filter(existsSync)
			.map((file) => readFileSync(file, 'latin1'));
		for (const text of [stdout, stderr, ...stored]) expect(text).not.toContain(FAKE_TMD_TOKEN);
	});

	it('exits 1 on a refused token though it stored some Points', async () => {
		const databasePath = tempDbPath();
		let asked = 0;
		const { results } = await runFetchTmdEntry({
			databasePath,
			now,
			respond: () =>
				++asked > 11 ? { kind: 'error', status: 401, message: 'no' } : { kind: 'sample' }
		});
		expect(results[0].status).toBe(1);
		expect(query(databasePath, RUNS)).toEqual([{ attempt: 1, status: 'partial', slot_points: 5 }]);
	});

	it('gives an empty page its values', async () => {
		const databasePath = tempDbPath();
		const page = () => {
			const db = openDb(databasePath);
			try {
				return loadDashboard(db, () => now, 2);
			} finally {
				db.$client.close();
			}
		};
		expect(page()).toMatchObject({ missingProvinces: 77, dataTime: null, fetchFailedBanner: true });

		await runFetchTmdEntry({ databasePath, now });
		expect(page()).toMatchObject({
			missingProvinces: 0,
			dataTime: new Date('2026-12-15T23:00:00Z'),
			fetchFailedBanner: false
		});
	});

	it('stops before any request without a token, and leaves the old data as it was', async () => {
		const databasePath = tempDbPath();
		databaseOfWeatherApi(databasePath).close();
		const before = weatherApiRowsIn(databasePath);
		const { results, requests, weatherApiRequests } = await runFetchTmdEntry({
			databasePath,
			now,
			env: { TMD_NWP_TOKEN: '' }
		});
		expect(results[0].status).toBe(1);
		expect(results[0].stderr).toContain('TMD_NWP_TOKEN is not set');
		expect(requests + weatherApiRequests).toBe(0);
		expect(weatherApiRowsIn(databasePath)).toEqual(before);
	});

	it('stops without DATABASE_PATH', async () => {
		const result = await runNode(['src/lib/server/fetch/fetch-tmd.ts'], { TMD_NWP_TOKEN: 'x' });
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('DATABASE_PATH is not set');
	});
});

/** Everything the TMD job stored, and what the page and /health say of it. */
function tmdState(databasePath: string) {
	const tables = ['point_hour', 'point_fetch', 'hourly_fetch_run'].map((table) =>
		query(databasePath, `SELECT * FROM ${table}`)
	);
	const db = openDb(databasePath);
	try {
		const { forecast, firstExpiry, ...tmd } = loadDashboard(db, () => now, 2);
		return { tables, tmd, tomorrow: forecast[0], health: healthOf(tmd, now), firstExpiry };
	} finally {
		db.$client.close();
	}
}

const bytesOf = (databasePath: string) =>
	[databasePath, `${databasePath}-wal`]
		.filter(existsSync)
		.map((file) => readFileSync(file, 'latin1'));

describe('the WeatherAPI job in the fetch entry', () => {
	const failing = (status: number, code: number): FakeWeatherApiAnswer => ({
		kind: 'error',
		status,
		code,
		message: `key ${FAKE_WEATHERAPI_KEY}`
	});
	const answering = (answer: FakeWeatherApiAnswer) => ({ respondWeatherApi: () => answer });
	const firstRow = 'SELECT status, error FROM weatherapi_fetch_run WHERE attempt = 1';

	type Broken = { respondWeatherApi?: RespondWeatherApi; env?: Record<string, string> };
	it.each<[string, RegExp, Broken]>([
		['a refused key', /HTTP 401, code 2006/, { env: { WEATHERAPI_KEY: 'a-wrong-key' } }],
		['HTTP 401', /HTTP 401, code 2008/, answering(failing(401, 2008))],
		['a used-up quota', /HTTP 403, code 2007/, answering(failing(403, 2007))],
		['HTTP 429 without end', /HTTP 429/, answering({ kind: 'rate-limited' })],
		['HTTP 500', /HTTP 500, code 9999/, answering(failing(500, 9999))],
		[
			'JSON of another shape',
			/malformed response/,
			answering({ kind: 'body', body: { key: FAKE_WEATHERAPI_KEY } })
		],
		[
			'a body that echoes the key',
			/malformed/,
			answering({ kind: 'body', body: FAKE_WEATHERAPI_KEY })
		],
		[
			'a server that is down',
			/request failed: ECONNREFUSED/,
			{ env: { WEATHERAPI_BASE_URL: 'http://127.0.0.1:2' } }
		],
		['a base URL that is none', /stopped: Invalid URL/, { env: { WEATHERAPI_BASE_URL: 'none' } }],
		['no key', /WEATHERAPI_KEY is not set/, { env: { WEATHERAPI_KEY: '' } }]
	])(
		'leaves TMD as a healthy run does on %s, says so, and the key is nowhere',
		async (_, logged, broken) => {
			const [healthyPath, brokenPath] = [tempDbPath(), tempDbPath()];
			const [healthyRun, brokenRun] = await Promise.all([
				runFetchTmdEntry({ databasePath: healthyPath, now }),
				runFetchTmdEntry({ databasePath: brokenPath, now, ...broken })
			]);
			const [{ status, stdout, stderr }] = brokenRun.results;
			expect([status, stderr]).toEqual([healthyRun.results[0].status, '']);
			expect(status).toBe(0);

			const healthy = tmdState(healthyPath);
			const state = tmdState(brokenPath);
			expect({ ...state, firstExpiry: null }).toEqual({ ...healthy, firstExpiry: null });
			expect(state.health.httpStatus).toBe(200);
			expect(query(brokenPath, 'SELECT * FROM weatherapi_point_day')).toEqual([]);

			const lines = stdout.trim().split('\n');
			const tmdLines = lines.filter((line) => !line.startsWith('fetch: weatherapi '));
			expect(tmdLines).toEqual(['fetch: run 1 attempt 1 ok, 77 of 77 points, 77 fetched']);
			expect(stdout).toMatch(logged);
			for (const text of [stdout, stderr, ...bytesOf(brokenPath)]) {
				expect(text).not.toContain(FAKE_WEATHERAPI_KEY);
				expect(text).not.toContain('a-wrong-key');
			}
		}
	);

	// The client's own timeout runs in real time, so the job is not waited for: TMD's result is there
	// long before WeatherAPI's first request times out.
	it('lets TMD finish while WeatherAPI hangs', async () => {
		const databasePath = tempDbPath();
		const weatherApi = await startFakeWeatherApi({ respond: () => ({ kind: 'hang' }) });
		const tmd = await startFakeTmd({ now: () => now });
		const child = spawn(process.execPath, ['src/lib/server/fetch/fetch-tmd.ts'], {
			env: {
				PATH: process.env.PATH,
				DATABASE_PATH: databasePath,
				TMD_NWP_TOKEN: FAKE_TMD_TOKEN,
				TMD_BASE_URL: tmd.baseUrl,
				WEATHERAPI_KEY: FAKE_WEATHERAPI_KEY,
				WEATHERAPI_BASE_URL: weatherApi.baseUrl,
				FIXED_NOW: now.toISOString()
			}
		});
		try {
			const [line] = await once(child.stdout, 'data');
			expect(String(line)).toBe('fetch: run 1 attempt 1 ok, 77 of 77 points, 77 fetched\n');
			expect(query(databasePath, RUNS)).toEqual([{ attempt: 1, status: 'ok', slot_points: 77 }]);
			expect(tmdState(databasePath).health).toMatchObject({
				httpStatus: 200,
				body: { dataTime: hourlySlotAt(now).toISOString(), missingProvinces: 0 }
			});
			expect(query(databasePath, firstRow)).toEqual([{ status: null, error: null }]);
		} finally {
			child.kill();
			await Promise.all([weatherApi.close(), tmd.close()]);
		}
	});

	it('finishes and stores its values though TMD refuses the token', async () => {
		const databasePath = tempDbPath();
		const { results } = await runFetchTmdEntry({
			databasePath,
			now,
			respond: () => ({ kind: 'error', status: 401, message: 'no' })
		});
		expect(results[0].status).toBe(1);
		expect(query(databasePath, 'SELECT count(*) AS n FROM weatherapi_point_day')).toEqual([
			{ n: 77 }
		]);
	});

	it('finishes and stores its values though the TMD job throws, which still exits 1', async () => {
		const databasePath = tempDbPath();
		const db = openDb(databasePath);
		db.$client.exec(
			"CREATE TRIGGER broken BEFORE UPDATE ON hourly_fetch_run BEGIN SELECT raise(ABORT, 'disk'); END"
		);
		db.$client.close();
		const { results } = await runFetchTmdEntry({ databasePath, now });
		expect(results[0].status).toBe(1);
		expect(query(databasePath, firstRow)).toEqual([{ status: 'ok', error: null }]);
	});

	it('leaves TMD and the exit code alone when it throws', async () => {
		const databasePath = tempDbPath();
		const db = openDb(databasePath);
		db.$client.exec('DROP TABLE weatherapi_point_day');
		db.$client.close();
		const { results } = await runFetchTmdEntry({ databasePath, now });
		expect(results[0]).toMatchObject({ status: 0, stderr: '' });
		expect(results[0].stdout).toContain('fetch: weatherapi stopped: no such table');
		expect(query(databasePath, RUNS)).toEqual([{ attempt: 1, status: 'ok', slot_points: 77 }]);
	});

	it('keeps the deadline of each job on its own clock', async () => {
		const databasePath = tempDbPath();
		await runFetchTmdEntry({
			databasePath,
			now,
			respond: () => ({ kind: 'rate-limited', retryAfter: '100' })
		});
		expect(query(databasePath, firstRow)).toEqual([{ status: 'ok', error: null }]);
	});
});
