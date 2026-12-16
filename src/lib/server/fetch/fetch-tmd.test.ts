import Database from 'better-sqlite3';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadDashboard } from '../dashboard.ts';
import { openDb } from '../db/client.ts';
import { FAKE_TMD_TOKEN, type FakeTmdAnswer } from '../testing/fake-tmd.ts';
import { runFetchEntry } from '../testing/fetch-entry.ts';
import { runFetchTmdEntry } from '../testing/fetch-tmd-entry.ts';
import { runNode } from '../testing/spawn.ts';
import { tempDbPath } from '../testing/temp-db.ts';

/** 06:10 on 2026-12-16 in Asia/Bangkok, inside an hourly slot and a WeatherAPI one. */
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
		const { results, requests } = await runFetchTmdEntry({ databasePath, now });
		expect(results).toEqual([
			{
				status: 0,
				stdout: 'fetch: run 1 attempt 1 ok, 77 of 77 points, 77 fetched\n',
				stderr: ''
			}
		]);
		expect(requests).toBe(155);
		expect(query(databasePath, RUNS)).toEqual([{ attempt: 1, status: 'ok', slot_points: 77 }]);
		expect(
			query(databasePath, 'SELECT count(DISTINCT point_id) AS points FROM point_hour')
		).toEqual([{ points: 77 }]);
	});

	it('runs once when the timer and a manual run start together', async () => {
		const databasePath = tempDbPath();
		openDb(databasePath).$client.close();
		const { results, requests } = await runFetchTmdEntry({ databasePath, now, jobs: 2 });
		expect(results.map((r) => r.status)).toEqual([0, 0]);
		expect(requests).toBe(155);
		expect(query(databasePath, RUNS)).toHaveLength(1);
		const output = results.map((r) => r.stdout).join('');
		expect(output.match(/^fetch: run 1 attempt 1 ok/gm)).toHaveLength(1);
		expect(output.match(/: no attempt for the slot /g)).toHaveLength(1);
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

	it('gives the page its values, and leaves the WeatherAPI data as it is', async () => {
		const databasePath = tempDbPath();
		await runFetchEntry({ databasePath, now });
		const weatherApiRows = () =>
			['fetch_run', 'forecast_hour', 'history_hour'].map((table) =>
				query(databasePath, `SELECT * FROM ${table}`)
			);
		const page = () => {
			const db = openDb(databasePath);
			try {
				return loadDashboard(db, () => now, 2);
			} finally {
				db.$client.close();
			}
		};
		const before = weatherApiRows();
		expect(before.map((rows) => rows.length)).toEqual([1, 77 * 39, 77 * 24]);
		expect(page()).toMatchObject({ missingProvinces: 77, dataTime: null, fetchFailedBanner: true });

		await runFetchTmdEntry({ databasePath, now });
		expect(page()).toMatchObject({
			missingProvinces: 0,
			dataTime: new Date('2026-12-15T23:00:00Z'),
			fetchFailedBanner: false
		});
		expect(weatherApiRows()).toEqual(before);
	});

	it('stops before any request without a token', async () => {
		const { results, requests } = await runFetchTmdEntry({
			databasePath: tempDbPath(),
			now,
			env: { TMD_NWP_TOKEN: '' }
		});
		expect(results[0].status).toBe(1);
		expect(results[0].stderr).toContain('TMD_NWP_TOKEN is not set');
		expect(requests).toBe(0);
	});

	it('stops without DATABASE_PATH', async () => {
		const result = await runNode(['src/lib/server/fetch/fetch-tmd.ts'], { TMD_NWP_TOKEN: 'x' });
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('DATABASE_PATH is not set');
	});
});
