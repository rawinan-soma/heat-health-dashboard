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
import { explore, type Choose } from './explore.ts';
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
// Inside a read transaction SQLite takes its snapshot at the first read, and no later commit is
// visible to the transaction. So the page stops before statements outside a transaction and
// before the first read inside one; stopping elsewhere would only explore states it cannot see.
let snapshotTaken = false;
const statement = Object.getPrototypeOf(new Database(':memory:').prepare('SELECT 1'));
for (const method of ['all', 'get', 'run', 'iterate'] as const) {
	const original = statement[method];
	statement[method] = function (this: Database.Statement, ...args: unknown[]) {
		if (gate && this.database === gate.sqlite) {
			if (/^BEGIN\b/.test(this.source)) snapshotTaken = false;
			else if (!/^(COMMIT|ROLLBACK)\b/.test(this.source)) {
				const inTransaction = gate.sqlite.inTransaction;
				if (!inTransaction || !snapshotTaken) gate.before();
				if (inTransaction) snapshotTaken = true;
			}
		}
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

	/** `onCommit` runs after each commit of the job, before anything else reads. */
	constructor(
		job: Omit<WriterJob, 'control'>,
		private onCommit: () => void
	) {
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
		if (this.state === WriterState.committed) {
			this.commits++;
			this.onCommit();
		}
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
	// The page's cache sees new data through the count of finished Fetch Runs, so history may only
	// be written by a transaction that finishes one.
	const counts = reference.$client.prepare(
		'SELECT (SELECT count(*) FROM history_hour) AS history, (SELECT count(*) FROM fetch_run WHERE status IS NOT NULL) AS finished'
	);
	let last = counts.get() as { history: number; finished: number };
	let historyWrites = 0;
	const writer = new Writer({ path, slot, startsAt: slot, attempts: setup.attempts }, () => {
		const now = counts.get() as { history: number; finished: number };
		if (now.history !== last.history) {
			historyWrites++;
			if (now.finished === last.finished) {
				throw new Error(
					`commit ${writer.commits} of the fetch job writes history_hour without finishing a Fetch Run`
				);
			}
		}
		last = now;
	});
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
		if (historyWrites === 0) throw new Error('the fetch job never wrote history_hour');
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

	// The page picks the set and reads its hours. The set is still valid at the page's instant, but
	// the fetch job, whose clock is a few seconds later, deletes it as expired. Before #20 the page
	// read in separate statements, and a commit in between showed the deleted set's time with every
	// Province missing; it now reads in one transaction, so that state can never show.
	it('shows a committed state when an attempt deletes the only set', async () => {
		const { runs } = await explore((choose) =>
			scenario(choose, {
				before: [
					{
						slot: slot - 24 * HOUR,
						fetchedAt: everyPoint(slot - 24 * HOUR + 7 * SECOND),
						humidity: 50
					}
				],
				attempts: ['all'],
				requests: [slot + 5 * SECOND]
			})
		);
		console.info(`the attempt that deletes the only set: ${runs} paths`);
		expect(runs).toBeGreaterThan(2);
	}, 120_000);
});
