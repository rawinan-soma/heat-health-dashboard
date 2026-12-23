import { asc } from 'drizzle-orm';
import { vi } from 'vitest';
import { points } from '../../../reference/index.ts';
import { dateBkk, hourlySlotAt } from '../../bangkok-time.ts';
import type { Clock } from '../../clock.ts';
import type { Db } from '../../db/client.ts';
import { hourlyFetchRun, pointFetch } from '../../db/schema.ts';
import { jobFailed, runHourlyFetchJob, type HourlyFetchJob } from '../../fetch/hourly-fetch.ts';
import { tmdApiFromEnv } from '../../fetch/tmd.ts';
import type { Choose } from './explore.ts';
import { HOUR, MINUTE } from './units.ts';

/**
 * Runs real hourly fetch jobs, each with the TMD client of the real entry and a rate limiter of its
 * own as a process has, on one virtual clock. `fetch` is replaced: it hands each request to the
 * explorer, which picks TMD's answer, how long it takes, or the job's death there. So is
 * `AbortSignal.timeout`, which here cuts a request off after the client's own timeout on the virtual
 * clock. A job only ever waits on its clock or on a request, so between two waits it runs alone, as
 * one step.
 */

/** What TMD does with a request. `takesMs` is 0 unless given. */
export type Answer = { label: string; takesMs?: number } & (
	| { kind: 'ok' }
	| { kind: 'status'; status: number; retryAfter?: string }
	/** TMD never answers, so only the client's timeout ends the request. */
	| { kind: 'hang' }
	/** The job is killed while it waits for this answer. */
	| { kind: 'killed' }
);

export type Request = {
	job: string;
	sentAt: number;
	/** Null when the job was killed during the request. */
	endedAt: number | null;
	answer: Answer;
	/** Null for the range check. */
	asks: { pointId: string; date: string; hours: number } | null;
	/** The hours TMD sent, by Unix seconds. */
	sent: Map<number, number>;
};

export type JobSpec = {
	name: string;
	startsAt: number;
	/** How late the job wakes from every wait on its clock; 0 unless given. */
	oversleepsMs?: number;
};

export type Run = typeof hourlyFetchRun.$inferSelect & { job: string };

/** The last fetch of each Point. */
export type Fetches = Map<string, typeof pointFetch.$inferSelect>;

export type Sim = {
	requests: Request[];
	/** Every Fetch Run in the order of its start, with the job that made it. */
	runs: Run[];
	/** What each job returned. A killed job returns nothing. */
	results: Map<string, HourlyFetchJob & { failed: boolean }>;
	/** What is stored after each attempt that ended. Temperatures are by `<point> <Unix seconds>`. */
	stored: { run: number; temps: Map<string, number>; fetches: Fetches }[];
};

type Waiter = { job: string; wakeAt: number; what: string; resume: () => void };

export async function simulateHourly(options: {
	db: Db;
	jobs: JobSpec[];
	/** The answers a request may get, given the requests before it. */
	answers: (request: Pick<Request, 'job' | 'asks' | 'sentAt'>, before: Request[]) => Answer[];
	/** The first hour TMD has at an instant; 00:00 of that day unless given. It has 72 hours. */
	rangeStart?: (at: number) => number;
	choose: Choose;
}): Promise<Sim> {
	const { db, jobs, answers, choose, rangeStart = midnight } = options;
	let time = Math.min(...jobs.map((job) => job.startsAt));
	let running = 0;
	let failure: unknown = null;
	const waiters: Waiter[] = [];
	const requests: Request[] = [];
	const results: Sim['results'] = new Map();
	const stored: Sim['stored'] = [];
	const owner = new Map<number, string>();
	const timeouts = new WeakMap<AbortSignal, { ms: number; controller: AbortController }>();

	const readRuns = () => db.select().from(hourlyFetchRun).orderBy(asc(hourlyFetchRun.id)).all();
	// Plain statements, prepared once: these run after every step of every path.
	const runStates = db.$client.prepare('SELECT id, status FROM hourly_fetch_run');
	/** Only the job that has just run can have started or ended an attempt. */
	const recordStep = (job: string) => {
		for (const run of runStates.all() as { id: number; status: string | null }[]) {
			if (!owner.has(run.id)) owner.set(run.id, job);
			if (run.status !== null && !stored.some((s) => s.run === run.id)) {
				stored.push({ run: run.id, temps: storedTemps(db), fetches: storedFetches(db) });
			}
		}
	};

	const block = (job: string, ms: number, what: string) =>
		new Promise<void>((resume) =>
			waiters.push({ job, wakeAt: time + Math.max(0, ms), what, resume })
		);

	const answerRequest = async (input: string | URL | globalThis.Request, init?: RequestInit) => {
		const url = new URL(String(input));
		const job = new Headers(init?.headers).get('authorization')!.replace('Bearer ', '');
		const asks = url.pathname.endsWith('/at')
			? {
					pointId: points.find(
						(p) =>
							String(p.lat) === url.searchParams.get('lat') &&
							String(p.lon) === url.searchParams.get('lon')
					)!.dist_code,
					date: url.searchParams.get('date')!,
					hours: Number(url.searchParams.get('duration'))
				}
			: null;
		const sentAt = time;
		const offered = answers({ job, asks, sentAt }, requests);
		const what = asks === null ? 'the range' : `${asks.pointId} from ${asks.date}`;
		const answer =
			offered[
				choose(offered.map((a) => `${job} at ${clockTime(time)} asks for ${what}: ${a.label}`))
			];
		const request: Request = { job, sentAt, endedAt: null, answer, asks, sent: new Map() };
		requests.push(request);
		if (answer.kind === 'killed') {
			running--;
			return new Promise<never>(() => {});
		}
		const timeout = timeouts.get(init!.signal!)!;
		const takesMs = answer.kind === 'hang' ? Infinity : (answer.takesMs ?? 0);
		const waitsMs = Math.min(takesMs, timeout.ms);
		if (waitsMs > 0) await block(job, waitsMs, `${job} gets its answer`);
		request.endedAt = time;
		if (takesMs >= timeout.ms) {
			timeout.controller.abort(new DOMException('timed out', 'TimeoutError'));
			throw init!.signal!.reason;
		}
		if (answer.kind === 'status') {
			const headers: HeadersInit =
				answer.retryAfter === undefined ? {} : { 'retry-after': answer.retryAfter };
			return new Response('{}', { status: answer.status, headers });
		}
		const first = rangeStart(sentAt);
		const last = first + 71 * HOUR;
		if (asks === null) {
			return Response.json({ hourly_data: { min: iso(first), max: iso(last) } });
		}
		const from = Date.parse(`${asks.date}T00:00:00+07:00`);
		// 00:00 and 12:00 keep the paths fast. Each request sends temperatures of its own,
		// far below 60 °C however many there are, because the client leaves out a hotter hour.
		for (let hour = 0; hour < asks.hours; hour += 12) {
			const at = from + hour * HOUR;
			if (at >= first && at <= last) {
				request.sent.set(at / 1000, requests.length / 100 + hour / 10_000);
			}
		}
		const forecasts = [...request.sent].map(([seconds, tc]) => ({
			time: iso(seconds * 1000),
			data: { tc, rh: 50 }
		}));
		return Response.json({ WeatherForecasts: [{ location: {}, forecasts }] });
	};

	const startJob = ({ name, oversleepsMs = 0 }: JobSpec) => {
		const clock: Clock = {
			now: () => new Date(time),
			sleep: (ms) => block(name, ms + oversleepsMs, `${name} wakes after ${ms + oversleepsMs} ms`)
		};
		const tmd = tmdApiFromEnv(clock, { TMD_NWP_TOKEN: name, TMD_BASE_URL: 'http://tmd.invalid' });
		running++;
		runHourlyFetchJob({ db, tmd, clock, slot: hourlySlotAt(clock.now()) })
			.then((job) => results.set(name, { ...job, failed: jobFailed(job) }))
			.catch((error) => (failure ??= error))
			.finally(() => running--);
	};

	for (const job of jobs) {
		waiters.push({
			job: job.name,
			wakeAt: job.startsAt,
			what: `${job.name} starts`,
			resume: () => startJob(job)
		});
	}
	const notStarted = new Set(jobs.map((job) => job.name));

	vi.stubGlobal('fetch', answerRequest);
	const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
		const controller = new AbortController();
		timeouts.set(controller.signal, { ms, controller });
		return controller.signal;
	});
	try {
		while (waiters.length > 0) {
			const wakeAt = Math.min(...waiters.map((w) => w.wakeAt));
			const due = waiters.filter((w) => w.wakeAt === wakeAt);
			const chosen = due[choose(due.map((w) => w.what))];
			waiters.splice(waiters.indexOf(chosen), 1);
			time = wakeAt;
			notStarted.delete(chosen.job);
			chosen.resume();
			// The job goes on until it waits again, ends or dies: only promise callbacks stand between.
			for (let turn = 0; ; turn++) {
				await new Promise((done) => setImmediate(done));
				if (running === waiters.filter((w) => !notStarted.has(w.job)).length) break;
				if (turn > 1000) throw new Error('a job neither waits nor ends');
			}
			if (failure) throw failure;
			recordStep(chosen.job);
		}
	} finally {
		vi.unstubAllGlobals();
		timeoutSpy.mockRestore();
	}
	return {
		requests,
		runs: readRuns().map((run) => ({ ...run, job: owner.get(run.id)! })),
		results,
		stored
	};
}

function storedTemps(db: Db): Map<string, number> {
	const rows = db.$client
		.prepare("SELECT point_id || ' ' || time_epoch, temp_c FROM point_hour")
		.raw()
		.all();
	return new Map(rows as [string, number][]);
}

function storedFetches(db: Db): Fetches {
	const rows = db.select().from(pointFetch).all();
	return new Map(rows.map((row) => [row.pointId, row]));
}

/** 00:00 Asia/Bangkok of the day of an instant. */
export const midnight = (at: number) => Date.parse(`${dateBkk(new Date(at))}T00:00:00+07:00`);

const iso = (at: number) => new Date(at + 7 * HOUR).toISOString().replace('.000Z', '+07:00');

/** The Asia/Bangkok time of an instant, in the words a counterexample uses. */
export const clockTime = (at: number) =>
	new Date(at + 7 * HOUR).toISOString().slice(11, 23).replace('.000', '');

/** Minutes and seconds of a duration, for a message. */
export const minutes = (ms: number) => `${Math.floor(ms / MINUTE)} min ${(ms % MINUTE) / 1000} s`;
