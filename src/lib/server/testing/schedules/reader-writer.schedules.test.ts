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
	writeSlots,
	type SlotSeed
} from './data-state.ts';
import { explore, type Choose } from './explore.ts';
import { DAY, HOUR, MINUTE, SECOND } from './units.ts';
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
	/** What earlier slots' attempts left in the database before the fetch job starts. */
	before: SlotSeed[];
	attempts: AttemptPlan[];
	/** Which job writes: TMD's, or WeatherAPI's (#87). */
	provider?: WriterJob['provider'];
	/** When each request comes, by the web process's clock. */
	requests: number[];
	/** What answers each request: the page's loadDashboard, or the real /health route. */
	via: 'page' | 'health';
};

/** An earlier slot that got every Point 7 s after it. */
const wholeSlot = (at: number): SlotSeed => ({
	slot: at,
	fetchedAt: () => at + 7 * SECOND,
	oldKhetAt: null,
	humidity: 50
});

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
	writeSlots(seed, setup.before);
	seed.$client.close();

	const page = openDb(path);
	const reference = drizzle(new Database(path), { schema }) as unknown as Db;
	// The page's cache sees new data through the id of each provider's latest finished Fetch Run, so a
	// value may only be written by a transaction that finishes a run of its provider with a higher id.
	const { provider = 'tmd' } = setup;
	const stored = reference.$client.prepare(
		{
			tmd: "SELECT (SELECT group_concat(point_id || ' ' || time_epoch || ' ' || temp_c || ' ' || humidity) FROM point_hour) || (SELECT group_concat(point_id || ' ' || fetched_at) FROM point_fetch) AS written, (SELECT max(id) FROM hourly_fetch_run WHERE status IS NOT NULL) AS finished",
			weatherapi:
				"SELECT (SELECT group_concat(point_id || ' ' || date_bkk || ' ' || daily_max_heat_index || ' ' || fetched_at) FROM weatherapi_point_day) AS written, (SELECT max(id) FROM weatherapi_fetch_run WHERE status IS NOT NULL) AS finished"
		}[provider]
	);
	type Stored = { written: string | null; finished: number | null };
	let last = stored.get() as Stored;
	let valueWrites = 0;
	const job = { path, slot, startsAt: slot, attempts: setup.attempts, provider };
	const writer = new Writer(job, () => {
		const now = stored.get() as Stored;
		if (now.written !== last.written) {
			valueWrites++;
			if ((now.finished ?? 0) <= (last.finished ?? 0)) {
				throw new Error(
					`commit ${writer.commits} of the fetch job writes values without finishing a Fetch Run later than the last`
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
		if (valueWrites === 0) throw new Error('the fetch job never wrote a value');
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

/** Fails unless the request read in exactly one read transaction, the cache's key included. */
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
				`at ${at} the page shows the Data Time ${shown.dataTime?.toISOString() ?? 'none'} with ${shown.missingProvinces} Provinces missing and the banner ${shown.fetchFailedBanner ? 'on' : 'off'}, which no committed state gives (after ${commits} commits)`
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
	// its snapshot. A statement outside the transaction, such as the cache's latest finished Fetch Run,
	// could read another state than the one the request answers with (#36), even where no answer the
	// paths reach shows it.
	it("reads in one read transaction, the cache's key included", async () => {
		const path = tempDbPath();
		const db = openDb(path);
		writeSlots(db, [wholeSlot(slot - 12 * HOUR)]);
		try {
			for (const request of ['computed', 'from the cache']) {
				const { reads } = await ask(via, db, slot + MINUTE, () => {});
				expectOneTransaction(via, reads, request);
			}
		} finally {
			db.$client.close();
		}
	});

	// An empty database answers 503, the attempt's half of the Points 503 too, with other values, and
	// the retry's 77 Points 200. The Data Time, the readings and the missing Provinces must all come
	// from one of those states.
	it('answers as a committed state when a retry completes the first slot', async () => {
		const { runs, statuses } = await exploreStatuses({
			before: [],
			attempts: ['half', 'all'],
			requests: [slot + MINUTE, slot + 20 * MINUTE],
			via
		});
		console.info(`${via}, a retry completes the first slot: ${runs} paths`);
		expect(runs).toBeGreaterThan(10);
		expect(statuses).toEqual([200, 503]);
	}, 120_000);

	// Half of the Points get new values over those of 2 h before, then the rest: no answer may mix
	// the readings of one commit with the Data Time or the run of another.
	it('answers as a committed state while new values replace older ones', async () => {
		const { runs, statuses } = await exploreStatuses({
			before: [wholeSlot(slot - 2 * HOUR)],
			attempts: ['half', 'all'],
			requests: [slot + MINUTE, slot + 20 * MINUTE],
			via
		});
		console.info(`${via}, new values replace older ones: ${runs} paths`);
		expect(runs).toBeGreaterThan(10);
		expect(statuses).toEqual([200]);
	}, 120_000);

	// The WeatherAPI job changes the day after tomorrow alone, and no Fetch Run of TMD (#87).
	it('answers as a committed state while WeatherAPI replaces older values', async () => {
		const { runs, statuses } = await exploreStatuses({
			before: [{ ...wholeSlot(slot - 2 * HOUR), weatherApiAt: () => slot - 2 * HOUR + 3 * SECOND }],
			attempts: ['half', 'all'],
			provider: 'weatherapi',
			requests: [slot + MINUTE, slot + 20 * MINUTE],
			via
		});
		console.info(`${via}, WeatherAPI replaces older values: ${runs} paths`);
		expect(runs).toBeGreaterThan(10);
		expect(statuses).toEqual([200]);
	}, 120_000);

	// The Points of the day before expire between the two requests. Before the commit /health answers
	// 503 (the Data Time is over 3 h old, then no Point has an unexpired forecast), after it 200 with the new values.
	it('answers as a committed state when the old values expire as an attempt brings new ones', async () => {
		const { runs, statuses } = await exploreStatuses({
			before: [wholeSlot(slot - DAY)],
			attempts: ['all'],
			requests: [slot + 7 * SECOND, slot + 7 * SECOND + 1],
			via
		});
		console.info(`${via}, old values expire as new ones come: ${runs} paths`);
		expect(runs).toBeGreaterThan(2);
		expect(statuses).toEqual([200, 503]);
	}, 120_000);
});
