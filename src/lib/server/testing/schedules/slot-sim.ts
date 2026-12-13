import { asc, eq } from 'drizzle-orm';
import type { Point } from '../../../reference/index.ts';
import type { Clock } from '../../clock.ts';
import type { Db } from '../../db/client.ts';
import { fetchRun, forecastHour, type FetchRunStatus } from '../../db/schema.ts';
import { runFetchJob, type FetchRunResult } from '../../fetch/run-fetch.ts';
import type { PointAnswer, WeatherApi } from '../../fetch/weatherapi.ts';
import type { Choose } from './explore.ts';

/**
 * Runs real fetch jobs for one Scheduled Slot on one virtual clock, and lets the explorer decide
 * everything the outside world decides: what WeatherAPI answers each request, and which job goes
 * first when two are due at the same instant. A job only ever waits on `clock.sleep` or on
 * `weatherApi.forecast`, so between two waits it runs alone, as one step; its SQLite transactions
 * happen inside those steps, as they do in the real process.
 */

export type AnswerOption = { label: string; answer: () => PointAnswer };

/** A request as WeatherAPI saw it, with the answer it got. `attempt` counts the job's own attempts. */
export type Request = { job: string; attempt: number; pointId: string; at: number; answer: string };

export type AttemptRow = {
	attempt: number;
	startedAt: number;
	finishedAt: number | null;
	status: FetchRunStatus | null;
	forecastPoints: number;
	fetchedPoints: number;
};

export type JobSpec = { name: string; startsAt: number };

export type SimResult = {
	requests: Request[];
	/** Each job's attempts as runFetchJob returned them, in order. */
	results: Map<string, FetchRunResult[]>;
	attempts: AttemptRow[];
	setPoints: string[];
	/** Points that got a forecast answer, over every attempt of the slot. */
	answeredPoints: Set<string>;
	/** Every Forecast Set in the database right after each attempt committed, in order. */
	setsAfter: { finishedAt: number; sets: SetCount[] }[];
};

/** A Forecast Set as stored: its slot, its oldest fetch (epoch ms) and its row count. */
export type SetCount = { slot: number; oldest: number; rows: number };

type Waiter = { job: string; wakeAt: number; what: string; start?: true; resume: () => void };

export async function simulateSlot(options: {
	db: Db;
	slot: Date;
	points: readonly Point[];
	jobs: JobSpec[];
	/** The answers a request may get, by the job's own attempt number. */
	answers: (attempt: number) => AnswerOption[];
	choose: Choose;
}): Promise<SimResult> {
	const { db, slot, jobs, answers, choose, points } = options;
	let time = Math.min(...jobs.map((job) => job.startsAt));
	const waiters: Waiter[] = [];
	const requests: Request[] = [];
	const results = new Map<string, FetchRunResult[]>();
	const answeredPoints = new Set<string>();
	const setsAfter: SimResult['setsAfter'] = [];
	let running = 0;
	let failure: unknown = null;

	const block = (job: string, wakeAt: number, what: string) =>
		new Promise<void>((resume) => waiters.push({ job, wakeAt, what, resume }));

	const startJob = (name: string) => {
		const clock: Clock = {
			now: () => new Date(time),
			sleep: (ms) => block(name, time + Math.max(0, ms), `${name} wakes after ${ms} ms`)
		};
		const weatherApi: WeatherApi = {
			async forecast(at) {
				const point = points.find((p) => p.lat === at.lat && p.lon === at.lon)!;
				const attempt = results.get(name)!.length + 1;
				await block(name, time, `${name} asks for ${point.dist_code}`);
				const options = answers(attempt);
				const pick =
					options[
						choose(
							options.map(
								(a) =>
									`${name} attempt ${attempt} at ${sinceSlot(time - slot.getTime())}: ${point.dist_code} answers ${a.label}`
							)
						)
					];
				const answer = pick.answer();
				requests.push({
					job: name,
					attempt,
					pointId: point.dist_code,
					at: time,
					answer: pick.label
				});
				if (answer.kind === 'forecast') answeredPoints.add(point.dist_code);
				return answer;
			}
		};
		results.set(name, []);
		running++;
		runFetchJob({ db, weatherApi, clock, slot, forecastDays: 0 }, (result) => {
			results.get(name)!.push(result);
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
	return { requests, results, attempts, setPoints, answeredPoints, setsAfter };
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
			'SELECT scheduled_slot AS slot, min(fetched_at) AS oldest, count(*) AS rows FROM forecast_hour GROUP BY scheduled_slot ORDER BY scheduled_slot'
		)
		.all() as SetCount[];
	return rows.map((row) => ({ ...row, slot: row.slot * 1000, oldest: row.oldest * 1000 }));
}
