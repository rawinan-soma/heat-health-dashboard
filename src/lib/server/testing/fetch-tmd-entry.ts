import { FAKE_TMD_TOKEN, startFakeTmd, type FakeTmdRange, type RespondTmd } from './fake-tmd.ts';
import { runNode, type ProcessResult } from './spawn.ts';

/**
 * Runs the real `pnpm fetch:tmd` entry against a fake TMD and into the SQLite file at
 * `databasePath`, on a clock that starts at `now` and moves only when the job waits. `jobs` starts
 * that many at once.
 */
export async function runFetchTmdEntry(options: {
	databasePath: string;
	now: Date;
	respond?: RespondTmd;
	range?: FakeTmdRange;
	jobs?: number;
	env?: Record<string, string>;
}): Promise<{ results: ProcessResult[]; requests: number }> {
	const { databasePath, now, respond, range, jobs = 1, env } = options;
	const fake = await startFakeTmd({ now: () => now, respond, range });
	try {
		const results = await Promise.all(
			Array.from({ length: jobs }, () =>
				runNode(['src/lib/server/fetch/fetch-tmd.ts'], {
					DATABASE_PATH: databasePath,
					TMD_NWP_TOKEN: FAKE_TMD_TOKEN,
					TMD_BASE_URL: fake.baseUrl,
					FIXED_NOW: now.toISOString(),
					...env
				})
			)
		);
		return { results, requests: fake.requests.length };
	} finally {
		await fake.close();
	}
}
