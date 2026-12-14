import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { Worker } from 'node:worker_threads';
import { afterAll, describe, expect, it } from 'vitest';
import { loadDashboard, type Dashboard } from '../../dashboard.ts';
import { openDb, type Db } from '../../db/client.ts';
import * as schema from '../../db/schema.ts';
import { healthOf, type Health } from '../../health.ts';
import { GET as healthRoute } from '../../../../routes/health/+server.ts';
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
 * mode, so a commit of the fetch job can fall between any two statements of a request. This check
 * stops the page and /health before each of their statements and lets the explorer decide whether
 * the fetch job commits its next transaction there.
 */

// 06:00 Asia/Bangkok on 2026-04-14.
const slot = Date.parse('2026-04-13T23:00:00Z');

type Setup = {
	/** The sets already in the database when the fetch job starts. */
	before: SetSeed[];
	attempts: AttemptPlan[];
	/** When each request comes, by the web process's clock. */
	requests: number[];
	/** What answers each request: the page's loadDashboard, or the real /health route. */
	via: 'page' | 'health';
};

const everyPoint = (at: number) => () => at;

type Via = Setup['via'];

// The web process's statements stop here when `gate` is set; every other connection runs freely.
// The gate also counts the request's read transactions and keeps any statement run outside one.
let gate: {
	sqlite: Database.Database;
	before: () => void;
	transactions: number;
	outside: string[];
} | null = null;
// Inside a read transaction SQLite takes its snapshot at the first read, and no later commit is
// visible to the transaction. So the page stops before statements outside a transaction and
// before the first read inside one; stopping elsewhere would only explore states it cannot see.
let snapshotTaken = false;
const statement = Object.getPrototypeOf(new Database(':memory:').prepare('SELECT 1'));
for (const method of ['all', 'get', 'run', 'iterate'] as const) {
	const original = statement[method];
	statement[method] = function (this: Database.Statement, ...args: unknown[]) {
		if (gate && this.database === gate.sqlite) {
			if (/^BEGIN\b/.test(this.source)) {
				snapshotTaken = false;
				gate.transactions++;
			} else if (!/^(COMMIT|ROLLBACK)\b/.test(this.source)) {
				const inTransaction = gate.sqlite.inTransaction;
				if (!inTransaction) gate.outside.push(this.source);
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

/** Runs the scenario and returns every /health status it saw, the page's included. */
async function scenario(choose: Choose, setup: Setup): Promise<number[]> {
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
	const statuses: number[] = [];
	try {
		for (const now of setup.requests) {
			// A request may answer what any committed state during it gives, and nothing else.
			const allowed = [expectedDashboard(reference, now)];
			const { answer } = await ask(setup.via, page, now, () => {
				while (writer.running && choose(['the web process reads', 'the fetch job commits']) === 1) {
					writer.step();
					allowed.push(expectedDashboard(reference, now));
				}
			});
			statuses.push(check(answer, allowed, now, writer.commits));
		}
		writer.finish();
		if (historyWrites === 0) throw new Error('the fetch job never wrote history_hour');
		// Once the job is done, a request at the last instant must answer the final state: no cache
		// may keep what an earlier request saw.
		const last = setup.requests.at(-1)!;
		const { answer } = await ask(setup.via, page, last, () => {});
		statuses.push(check(answer, [expectedDashboard(reference, last)], last, writer.commits));
		return statuses;
	} finally {
		gate = null;
		if (writer.running) writer.finish();
		page.$client.close();
		reference.$client.close();
	}
}

type Answer =
	{ via: 'page'; dashboard: Dashboard } | { via: 'health'; status: number; body: Health['body'] };

const who = (via: Via) => (via === 'page' ? 'the page' : '/health');

type Reads = { transactions: number; outside: string[] };

/**
 * One request through the page's loadDashboard or the real /health route, stopping before its
 * statements. Returns its answer and how it read.
 */
async function ask(
	via: Via,
	db: Db,
	now: number,
	before: () => void
): Promise<{ answer: Answer; reads: Reads }> {
	const reads = { sqlite: db.$client, before, transactions: 0, outside: [] as string[] };
	gate = reads;
	let answer: Answer;
	try {
		if (via === 'health') {
			const locals = {
				db,
				now: () => new Date(now),
				forecastDays: FORECAST_DAYS,
				imageDir: null,
				siteUrl: null
			} satisfies App.Locals;
			const response = await healthRoute({ locals } as Parameters<typeof healthRoute>[0]);
			answer = { via, status: response.status, body: await response.json() };
		} else {
			answer = { via, dashboard: loadDashboard(db, () => new Date(now), FORECAST_DAYS) };
		}
	} finally {
		gate = null;
	}
	return { answer, reads: { transactions: reads.transactions, outside: reads.outside } };
}

/** Fails unless the request read in exactly one read transaction, the cache's count included. */
function expectOneTransaction(via: Via, reads: Reads, request: string) {
	expect(
		reads.outside,
		`${request}, ${who(via)} runs statements outside its read transaction, so it can read across a commit`
	).toEqual([]);
	expect(reads.transactions, `${request}, ${who(via)} reads in more than one transaction`).toBe(1);
}

/** Throws unless `answer` is what some state in `allowed` gives; returns its /health status. */
function check(answer: Answer, allowed: Dashboard[], now: number, commits: number): number {
	const at = new Date(now).toISOString();
	if (answer.via === 'page') {
		const shown = answer.dashboard;
		const match = allowed.find((expected) => isDeepStrictEqual(shown, expected));
		if (!match) {
			throw new Error(
				`at ${at} the page shows the set fetched at ${shown.fetchedAt?.toISOString() ?? 'none'} with ${shown.missingProvinces} Provinces missing and the banner ${shown.fetchFailedBanner ? 'on' : 'off'}, which no committed state gives (after ${commits} commits)`
			);
		}
		const health = healthOf(shown, new Date(now));
		expect(health).toEqual(expectedHealth(match, now));
		return health.httpStatus;
	}
	const answers = allowed.map((dashboard) => expectedHealth(dashboard, now));
	const { status, body } = answer;
	if (!answers.some((a) => a.httpStatus === status && isDeepStrictEqual(a.body, body))) {
		throw new Error(
			`at ${at} /health answers ${status} ${JSON.stringify(body)}, which no committed state gives (committed states answer ${answers.map((a) => a.httpStatus).join(', ')}, after ${commits} commits)`
		);
	}
	return status;
}

/** Explores `setup` and returns its path count and the /health statuses its paths reached. */
async function exploreStatuses(setup: Setup) {
	const statuses = new Set<number>();
	const { runs } = await explore(async (choose) => {
		for (const status of await scenario(choose, setup)) statuses.add(status);
	});
	return { runs, statuses: [...statuses].sort((a, b) => a - b) };
}

describe.each(['page', 'health'] as const)('%s reading while the fetch job writes', (via) => {
	// The checks below explore commits only where a request reads outside a transaction or takes
	// its snapshot. A statement outside the transaction, such as the cache's count of finished Fetch
	// Runs, could read another state than the one the request answers with (#36), even where no
	// answer the paths reach shows it.
	it("reads in one read transaction, the cache's count included", async () => {
		const path = tempDbPath();
		const db = openDb(path);
		writeSets(db, [
			{ slot: slot - 12 * HOUR, fetchedAt: everyPoint(slot - 12 * HOUR + 7 * SECOND), humidity: 50 }
		]);
		try {
			for (const request of ['computed', 'from the cache']) {
				const { reads } = await ask(via, db, slot + MINUTE, () => {});
				expectOneTransaction(via, reads, request);
			}
		} finally {
			db.$client.close();
		}
	});

	// A set from 12 h earlier answers 200, the attempt's partial set 503 (it never falls back to the
	// older set), and the retry's whole set 200 again. The set's time, its readings and its missing
	// Provinces must all come from one of those states.
	it('answers as a committed state when a retry completes a partial set', async () => {
		const { runs, statuses } = await exploreStatuses({
			before: [
				{
					slot: slot - 12 * HOUR,
					fetchedAt: everyPoint(slot - 12 * HOUR + 7 * SECOND),
					humidity: 50
				}
			],
			attempts: ['half', 'all'],
			requests: [slot + MINUTE, slot + 20 * MINUTE],
			via
		});
		console.info(`${via}, a retry completes a partial set: ${runs} paths`);
		expect(runs).toBeGreaterThan(10);
		expect(statuses).toEqual([200, 503]);
	}, 120_000);

	// The request picks the set and reads its hours. The set is still valid at the request's
	// instant, but the fetch job, whose clock is a few seconds later, deletes it as expired. Before
	// #20 the page read in separate statements, and a commit in between showed the deleted set's
	// time with every Province missing, and /health answered 503 for it (#36). Before the commit
	// /health answers 503 stale (the set is over 13 h old), after it 200 with the new set.
	it('answers as a committed state when an attempt deletes the only set', async () => {
		const { runs, statuses } = await exploreStatuses({
			before: [
				{
					slot: slot - 24 * HOUR,
					fetchedAt: everyPoint(slot - 24 * HOUR + 7 * SECOND),
					humidity: 50
				}
			],
			attempts: ['all'],
			requests: [slot + 5 * SECOND],
			via
		});
		console.info(`${via}, the attempt that deletes the only set: ${runs} paths`);
		expect(runs).toBeGreaterThan(2);
		expect(statuses).toEqual([200, 503]);
	}, 120_000);
});
