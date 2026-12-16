import { asc, eq } from 'drizzle-orm';
import type { Point } from '../../../reference/index.ts';
import type { Clock } from '../../clock.ts';
import type { Db } from '../../db/client.ts';
import { fetchRun, forecastHour, historyHour, type FetchRunStatus } from '../../db/schema.ts';
import { runFetchJob, type FetchRunResult } from '../../fetch/run-fetch.ts';
import type { PointAnswer, WeatherApi } from '../../fetch/weatherapi.ts';
import { OLD_KHET } from '../old-khet.ts';
import type { Choose } from './explore.ts';

/**
 * Runs real fetch jobs for one Scheduled Slot on one virtual clock, and lets the explorer decide
 * everything the outside world decides: what WeatherAPI answers each request, and which job goes
 * first when two are due at the same instant. A job only ever waits on `clock.sleep` or on a
 * `weatherApi` request, so between two waits it runs alone, as one step; its SQLite transactions
 * happen inside those steps, as they do in the real process.
 */

/** A possible answer; a history answer is built for the day the request asked. */
export type AnswerOption = { label: string; answer: (date: string) => PointAnswer };

export type Endpoint = 'forecast' | 'history';

/** A request as WeatherAPI saw it, with the answer it got. `attempt` counts the job's own attempts. */
export type Request = {
	job: string;
	attempt: number;
	endpoint: Endpoint;
	pointId: string;
	at: number;
	answer: string;
	/** `history_hour` rows of the Point's day before the request, for a history request. */
	historyRowsBefore?: number;
};

export type AttemptRow = {
	attempt: number;
	startedAt: number;
	finishedAt: number | null;
	status: FetchRunStatus | null;
	forecastPoints: number;
	fetchedPoints: number;
};

export type JobSpec = { name: string; startsAt: number };

/**
 * When an attempt of the slot ran, to the millisecond: from the step that recorded its Fetch Run
 * to its finish. `job` is null and `end` null for an unfinished run the database held at the start.
 */
export type Span = {
	id: number;
	attempt: number;
	job: string | null;
	start: number;
	end: number | null;
};

export type SimResult = {
	requests: Request[];
	/** Each job's attempts as runFetchJob returned them, in order. */
	results: Map<string, FetchRunResult[]>;
	attempts: AttemptRow[];
	setPoints: string[];
	/** Points that got a forecast answer, over every attempt of the slot. */
	answeredPoints: Set<string>;
	/** `history_hour` rows per Point and Asia/Bangkok day, keyed `<dist_code> <date>`, at the end. */
	historyRows: Map<string, number>;
	/** Every Forecast Set in the database right after each attempt committed, in order. */
	setsAfter: { finishedAt: number; sets: SetCount[] }[];
	/** Every attempt of the slot, in the order of its Fetch Run. */
	spans: Span[];
};

/**
 * A slot's rows as stored: its slot, its oldest fetch (epoch ms) and its row count. The oldest fetch
 * is that of its Points, and that of the old khet only when the slot holds nothing else.
 */
export type SetCount = { slot: number; oldest: number; rows: number };

type Waiter = { job: string; wakeAt: number; what: string; start?: true; resume: () => void };

export async function simulateSlot(options: {
	db: Db;
	slot: Date;
	points: readonly Point[];
	jobs: JobSpec[];
	/** The answers a forecast request may get, by the job's own attempt number. */
	answers: (attempt: number) => AnswerOption[];
	/** The answers a history request may get; one complete day unless given. */
	historyAnswers?: (attempt: number) => AnswerOption[];
	choose: Choose;
}): Promise<SimResult> {
	const { db, slot, jobs, answers, choose, points } = options;
	const historyAnswers = options.historyAnswers ?? (() => [COMPLETE_HISTORY]);
	let time = Math.min(...jobs.map((job) => job.startsAt));
	const waiters: Waiter[] = [];
	const requests: Request[] = [];
	const results = new Map<string, FetchRunResult[]>();
	const answeredPoints = new Set<string>();
	const setsAfter: SimResult['setsAfter'] = [];
	const spans = new Map<number, Span>();
	const finished = new Map<number, { job: string; end: number }>();
	/** Runs recorded since the last look start now: a job records one only inside a step. */
	const recordStarts = (start?: number) => {
		const rows = db.$client
			.prepare(
				'SELECT id, attempt, started_at AS startedAt FROM fetch_run WHERE scheduled_slot = ? ORDER BY id'
			)
			.all(slot.getTime() / 1000) as { id: number; attempt: number; startedAt: number }[];
		for (const row of rows) {
			if (spans.has(row.id)) continue;
			spans.set(row.id, {
				id: row.id,
				attempt: row.attempt,
				job: null,
				start: start ?? row.startedAt * 1000,
				end: null
			});
		}
	};
	recordStarts();
	let running = 0;
	let failure: unknown = null;

	const block = (job: string, wakeAt: number, what: string) =>
		new Promise<void>((resume) => waiters.push({ job, wakeAt, what, resume }));

	const startJob = (name: string) => {
		const clock: Clock = {
			now: () => new Date(time),
			sleep: (ms) => block(name, time + Math.max(0, ms), `${name} wakes after ${ms} ms`)
		};
		const ask = async (
			endpoint: Endpoint,
			at: { lat: number; lon: number },
			date: string,
			offered: (attempt: number) => AnswerOption[]
		) => {
			const point = points.find((p) => p.lat === at.lat && p.lon === at.lon)!;
			const attempt = results.get(name)!.length + 1;
			await block(name, time, `${name} asks for the ${endpoint} of ${point.dist_code}`);
			const historyRowsBefore =
				endpoint === 'history' ? historyRowsOf(db, point.dist_code, date) : undefined;
			const options = offered(attempt);
			const what = endpoint === 'forecast' ? point.dist_code : `${point.dist_code} history`;
			const pick =
				options[
					choose(
						options.map(
							(a) =>
								`${name} attempt ${attempt} at ${sinceSlot(time - slot.getTime())}: ${what} answers ${a.label}`
						)
					)
				];
			const answer = pick.answer(date);
			requests.push({
				job: name,
				attempt,
				endpoint,
				pointId: point.dist_code,
				at: time,
				answer: pick.label,
				historyRowsBefore
			});
			if (endpoint === 'forecast' && answer.kind === 'hours') answeredPoints.add(point.dist_code);
			return answer;
		};
		const weatherApi: WeatherApi = {
			forecast: (at) => ask('forecast', at, '', answers),
			history: (at, date) => ask('history', at, date, historyAnswers)
		};
		results.set(name, []);
		running++;
		runFetchJob({ db, weatherApi, clock, slot, forecastDays: 0 }, (result) => {
			results.get(name)!.push(result);
			finished.set(result.id, { job: name, end: result.finishedAt.getTime() });
			setsAfter.push({ finishedAt: result.finishedAt.getTime(), sets: setCounts(db) });
		})
			.catch((error) => (failure ??= error))
			.finally(() => running--);
	};

	for (const job of jobs) {
		waiters.push({
			job: job.name,
			wakeAt: job.startsAt,
			what: `${job.name} starts`,
			start: true,
			resume: () => startJob(job.name)
		});
	}

	for (;;) {
		// Every running job goes on until it waits again or ends. SQLite calls are synchronous, so
		// only promise callbacks stand between two waits.
		for (let turn = 0; running > waiters.filter((w) => !w.start).length; turn++) {
			if (turn > 1000) throw new Error('a job neither waits nor ends');
			await new Promise((done) => setImmediate(done));
		}
		if (failure) throw failure;
		recordStarts(time);
		if (waiters.length === 0) break;
		const next = Math.min(...waiters.map((w) => w.wakeAt));
		const due = waiters.filter((w) => w.wakeAt === next);
		const chosen = due[choose(due.map((w) => w.what))];
		waiters.splice(waiters.indexOf(chosen), 1);
		time = next;
		chosen.resume();
	}
	if (running > 0) throw new Error(`${running} job(s) neither finished nor waited`);

	const attempts = db
		.select({
			attempt: fetchRun.attempt,
			startedAt: fetchRun.startedAt,
			finishedAt: fetchRun.finishedAt,
			status: fetchRun.status,
			forecastPoints: fetchRun.forecastPoints,
			fetchedPoints: fetchRun.fetchedPoints
		})
		.from(fetchRun)
		.where(eq(fetchRun.scheduledSlot, slot))
		.orderBy(asc(fetchRun.id))
		.all()
		.map((row) => ({
			...row,
			startedAt: row.startedAt.getTime(),
			finishedAt: row.finishedAt?.getTime() ?? null
		}));
	const setPoints = db
		.selectDistinct({ pointId: forecastHour.pointId })
		.from(forecastHour)
		.where(eq(forecastHour.scheduledSlot, slot))
		.all()
		.map((row) => row.pointId)
		.sort();
	const historyRows = new Map<string, number>();
	const stored = db
		.select({ pointId: historyHour.pointId, dateBkk: historyHour.dateBkk })
		.from(historyHour)
		.all();
	for (const { pointId, dateBkk } of stored) {
		const key = `${pointId} ${dateBkk}`;
		historyRows.set(key, (historyRows.get(key) ?? 0) + 1);
	}
	const spanList = [...spans.values()].map((span) => ({ ...span, ...finished.get(span.id) }));
	return {
		requests,
		results,
		attempts,
		setPoints,
		answeredPoints,
		setsAfter,
		historyRows,
		spans: spanList
	};
}

/** `hours` distinct hours of `date` from 00:00 Asia/Bangkok, as a history answer holds them. */
export function dayHours(date: string, hours: number): PointAnswer {
	const midnight = Date.parse(`${date}T00:00:00+07:00`) / 1000;
	return {
		kind: 'hours',
		hours: Array.from({ length: hours }, (_, hour) => ({
			timeEpoch: midnight + hour * 3600,
			tempC: 33,
			humidity: 55,
			heatindexC: 0
		}))
	};
}

export const COMPLETE_HISTORY: AnswerOption = {
	label: 'a complete history day',
	answer: (date) => dayHours(date, 24)
};

function historyRowsOf(db: Db, pointId: string, date: string): number {
	return db.$client
		.prepare('SELECT count(*) FROM history_hour WHERE point_id = ? AND date_bkk = ?')
		.pluck()
		.get(pointId, date) as number;
}

/** An offset from the slot in the words a counterexample uses, such as "slot + 15 min 0.1 s". */
export function sinceSlot(ms: number): string {
	const seconds = Math.round(ms / 100) / 10;
	const minutes = Math.trunc(seconds / 60);
	const rest = Math.round((seconds - minutes * 60) * 10) / 10;
	return `slot + ${minutes} min${rest ? ` ${rest} s` : ''}`;
}

export function setCounts(db: Db): SetCount[] {
	const rows = db.$client
		.prepare(
			'SELECT scheduled_slot AS slot, coalesce(min(CASE WHEN point_id <> ? THEN fetched_at END), min(fetched_at)) AS oldest, count(*) AS rows FROM forecast_hour GROUP BY scheduled_slot ORDER BY scheduled_slot'
		)
		.all(OLD_KHET) as SetCount[];
	return rows.map((row) => ({ ...row, slot: row.slot * 1000, oldest: row.oldest * 1000 }));
}
