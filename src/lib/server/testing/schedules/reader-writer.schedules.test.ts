import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { Worker } from 'node:worker_threads';
import { afterAll, describe, expect, it } from 'vitest';
import { loadDashboard, type Dashboard } from '../../dashboard.ts';
import { openDb, type Db } from '../../db/client.ts';
import * as schema from '../../db/schema.ts';
import { healthOf } from '../../health.ts';
import { tempDbPath } from '../temp-db.ts';
import {
	expectedDashboard,
	expectedHealth,
	FORECAST_DAYS,
	writeSets,
	type SetSeed
} from './data-state.ts';
import { explore, describePath, type Choose } from './explore.ts';
import { HOUR, MINUTE, SECOND } from './units.ts';
import { STATE, TURN, WriterState, type AttemptPlan, type WriterJob } from './writer-protocol.ts';

/**
 * The web process reads SQLite while the fetch job writes it, each on its own connection in WAL
 * mode. loadDashboard reads in several statements without a transaction around them, so a commit
 * of the fetch job can fall between any two of them. This check stops the page before each of its
 * statements and lets the explorer decide whether the fetch job commits its next transaction there.
 */

// 06:00 Asia/Bangkok on 2026-04-14.
const slot = Date.parse('2026-04-13T23:00:00Z');

type Setup = {
	/** The sets already in the database when the fetch job starts. */
	before: SetSeed[];
	attempts: AttemptPlan[];
	/** When each page request comes, by the web process's clock. */
	requests: number[];
};

const everyPoint = (at: number) => () => at;

// The page's own statements stop here when `gate` is set; every other connection runs freely.
let gate: { sqlite: Database.Database; before: () => void } | null = null;
const statement = Object.getPrototypeOf(new Database(':memory:').prepare('SELECT 1'));
for (const method of ['all', 'get', 'run', 'iterate'] as const) {
	const original = statement[method];
	statement[method] = function (this: Database.Statement, ...args: unknown[]) {
		if (gate && this.database === gate.sqlite) gate.before();
		return original.apply(this, args);
	};
}

let thread: Worker | undefined;
afterAll(() => thread?.terminate());

/** The fetch job of one path, run in the shared worker thread one commit at a time. */
class Writer {
	private control = new Int32Array(new SharedArrayBuffer(8));
	state: WriterState = WriterState.ready;
	commits = 0;

	constructor(job: Omit<WriterJob, 'control'>) {
		thread ??= new Worker(new URL('./writer-worker.ts', import.meta.url));
		Atomics.store(this.control, TURN, 1);
		thread.postMessage({ ...job, control: this.control.buffer });
		this.wait();
	}

	/** Lets the fetch job run until its next commit or its end. */
	step() {
		Atomics.store(this.control, TURN, 1);
		Atomics.notify(this.control, TURN);
		this.wait();
		if (this.state === WriterState.committed) this.commits++;
	}

	get running() {
		return this.state === WriterState.ready || this.state === WriterState.committed;
	}

	finish() {
		while (this.running) this.step();
	}

	private wait() {
		if (Atomics.wait(this.control, TURN, 1, 30_000) === 'timed-out') {
			throw new Error('the fetch job neither committed nor ended within 30 s');
		}
		this.state = Atomics.load(this.control, STATE) as WriterState;
		if (this.state === WriterState.failed) throw new Error('the fetch job threw: see its stderr');
	}
}

async function scenario(choose: Choose, setup: Setup) {
	const path = tempDbPath();
	const seed = openDb(path);
	writeSets(seed, setup.before);
	seed.$client.close();

	const page = openDb(path);
	const reference = drizzle(new Database(path), { schema }) as unknown as Db;
	const writer = new Writer({ path, slot, startsAt: slot, attempts: setup.attempts });
	try {
		for (const now of setup.requests) {
			// The page may show what any committed state during its request gives, and nothing else.
			const allowed = [expectedDashboard(reference, now)];
			gate = {
				sqlite: page.$client,
				before: () => {
					while (writer.running && choose(['the page reads', 'the fetch job commits']) === 1) {
						writer.step();
						allowed.push(expectedDashboard(reference, now));
					}
				}
			};
			const shown = loadDashboard(page, () => new Date(now), FORECAST_DAYS);
			gate = null;
			checkShown(shown, allowed, now, writer.commits);
		}
		writer.finish();
		// Once the job is done, a request at the last instant must show the final state: no cache
		// may keep what an earlier request saw.
		const last = setup.requests.at(-1)!;
		checkShown(
			loadDashboard(page, () => new Date(last), FORECAST_DAYS),
			[expectedDashboard(reference, last)],
			last,
			writer.commits
		);
	} finally {
		gate = null;
		if (writer.running) writer.finish();
		page.$client.close();
		reference.$client.close();
	}
}

function checkShown(shown: Dashboard, allowed: Dashboard[], now: number, commits: number) {
	const match = allowed.find((expected) => isDeepStrictEqual(shown, expected));
	if (!match) {
		const missing = shown.missingProvinces;
		throw new Error(
			`at ${new Date(now).toISOString()} the page shows the set fetched at ${shown.fetchedAt?.toISOString() ?? 'none'} with ${missing} Provinces missing and the banner ${shown.fetchFailedBanner ? 'on' : 'off'}, which no committed state gives (after ${commits} commits)`
		);
	}
	const health = healthOf(shown, new Date(now));
	expect(health).toEqual(expectedHealth(match, now));
}

describe('the page reading while the fetch job writes', () => {
	it('shows a committed state when a retry completes a partial set', async () => {
		const { runs } = await explore((choose) =>
			scenario(choose, {
				before: [
					{
						slot: slot - 12 * HOUR,
						fetchedAt: everyPoint(slot - 12 * HOUR + 7 * SECOND),
						humidity: 50
					}
				],
				attempts: ['half', 'all'],
				requests: [slot + MINUTE, slot + 20 * MINUTE]
			})
		);
		console.info(`a retry completes a partial set: ${runs} paths`);
		expect(runs).toBeGreaterThan(10);
	}, 120_000);

	// Known finding, not fixed here: the page picks the set in one statement and reads its hours in
	// the next. The set is still valid at the page's instant, but the fetch job, whose clock is a few
	// seconds later, deletes it as expired. When that commit falls in between, the page shows the
	// deleted set's time with every Province missing and no banner, and /health answers 503 once.
	// When loadDashboard reads in one transaction this test fails: make it assert no path fails.
	it('can show a deleted set with no Province (known finding)', async () => {
		const messages = new Set<string>();
		const result = await explore(
			async (choose) => {
				try {
					await scenario(choose, {
						before: [
							{
								slot: slot - 24 * HOUR,
								fetchedAt: everyPoint(slot - 24 * HOUR + 7 * SECOND),
								humidity: 50
							}
						],
						attempts: ['all'],
						requests: [slot + 5 * SECOND]
					});
				} catch (error) {
					messages.add((error as Error).message.replace(/after \d+ commits/, 'after N commits'));
					throw error;
				}
			},
			{ collect: true }
		);
		expect(
			result.failures,
			'the finding is fixed: turn this test into one that every path shows a committed state'
		).toBeGreaterThan(0);
		console.info(
			`the attempt that deletes the only set: ${result.runs} paths, ${result.failures} fail; shortest:\n${describePath(result.shortest!.path, result.shortest!.error)}`
		);
		expect([...messages]).toEqual([
			'at 2026-04-13T23:00:05.000Z the page shows the set fetched at 2026-04-12T23:00:07.000Z with 77 Provinces missing and the banner off, which no committed state gives (after N commits)'
		]);
	}, 120_000);
});
