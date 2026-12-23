import { eq, sql } from 'drizzle-orm';
import { points, type Point } from '../../reference/index.ts';
import { dateBkk } from '../bangkok-time.ts';
import type { Clock } from '../clock.ts';
import type { Db } from '../db/client.ts';
import { hourlyFetchRun, pointFetch, pointHour, type FetchRunStatus } from '../db/schema.ts';
import {
	ATTEMPT_DEADLINE_MS,
	holdsLease,
	inAttemptOrder,
	MAX_ATTEMPTS,
	nextAttempt,
	retryAt,
	slotStatus,
	stepAfterProblem,
	type AttemptRefusal,
	type AttemptStop
} from './hourly-policy.ts';
import type { RequestProblem } from './request.ts';
import { planRequests, type TmdApi, type TmdHour } from './tmd.ts';

export type HourlyFetchDeps = { db: Db; tmd: TmdApi; clock: Clock; slot: Date };

export type AttemptResult = {
	id: number;
	attempt: number;
	status: FetchRunStatus;
	/** The Points the slot has after this attempt, and those this attempt fetched. */
	slotPoints: number;
	fetchedPoints: number;
	stoppedBy: AttemptStop | null;
	finishedAt: Date;
};

/** A refused attempt, with the instant the slot refused it and how many attempts the slot had. */
export type Refused = (AttemptRefusal | { refused: 'no-request-left' }) & {
	at: Date;
	slotAttempts: number;
};

export type HourlyFetchJob = { attempts: AttemptResult[]; refused: Refused | null };

export const runHourlyFetchJob = (deps: HourlyFetchDeps): Promise<HourlyFetchJob> =>
	runSlotJob(deps, 'fetch:', () => runAttempt(deps));

/**
 * The fetch job for one hourly Scheduled Slot: it makes attempts, five minutes apart, until the slot
 * has every Point, the provider refuses the token or no attempt is left. It stops, calling nothing,
 * when the slot refuses an attempt. Every rule on attempts is in hourly-policy.ts. Each log line
 * starts with `log`.
 */
export async function runSlotJob(
	{ clock, slot }: Pick<HourlyFetchDeps, 'clock' | 'slot'>,
	log: string,
	runAttempt: () => Promise<AttemptResult | Refused>
): Promise<HourlyFetchJob> {
	const attempts: AttemptResult[] = [];
	for (;;) {
		const outcome = await runAttempt();
		if ('refused' in outcome) {
			console.log(refusalLine(log, slot, outcome));
			return { attempts, refused: outcome };
		}
		attempts.push(outcome);
		const { id, attempt, status, slotPoints, fetchedPoints } = outcome;
		console.log(
			`${log} run ${id} attempt ${attempt} ${status}, ${slotPoints} of ${points.length} points, ${fetchedPoints} fetched`
		);
		const next = retryAt(slot, outcome);
		if (next === null) return { attempts, refused: null };
		await sleepUntil(clock, next);
	}
}

/** A timer may fire a millisecond early, and the slot would turn away an attempt that early. */
async function sleepUntil(clock: Clock, instant: Date) {
	for (;;) {
		const ms = instant.getTime() - clock.now().getTime();
		if (ms <= 0) return;
		await clock.sleep(ms);
	}
}

/**
 * Whether the fetch entry exits 1: TMD refused the token, whatever the slot has, or the job's last
 * attempt failed and is the slot's last. A job that another job's attempt has followed leaves the
 * report to that job. A job that wakes too late for its retry, with no attempt after its own, exits 1:
 * nobody else would report the failure.
 */
export function jobFailed({ attempts, refused }: HourlyFetchJob): boolean {
	const last = attempts.at(-1);
	if (last?.stoppedBy === 'unauthorized') return true;
	return last?.status === 'failed' && (refused === null || refused.slotAttempts === last.attempt);
}

function refusalLine(log: string, slot: Date, refusal: Refused): string {
	const line = `${log} no attempt for the slot ${slot.toISOString()} at ${refusal.at.toISOString()}`;
	switch (refusal.refused) {
		case 'complete':
			return `${line}: it has every point`;
		case 'no-attempt-left':
			return `${line}: it had ${MAX_ATTEMPTS} attempts`;
		case 'outside-window':
			return `${line}: too late for an attempt to end before the next slot`;
		case 'busy':
			return `${line}: attempt ${refusal.attempt}, started at ${refusal.startedAt.toISOString()}, has not finished`;
		case 'too-soon':
			return `${line}: attempt ${refusal.attempt} has just finished, the next may start at ${refusal.mayStartAt.toISOString()}`;
		case 'no-request-left':
			return `${line}: it used its share of the monthly quota`;
	}
}

type PointForecast = { point: Point; hours: TmdHour[]; fetchedAt: Date };

/** What the requests of an attempt got: whole Points only, and why the others failed. */
type Harvest = { fetched: PointForecast[]; failures: string[]; stoppedBy: AttemptStop | null };

async function runAttempt(deps: HourlyFetchDeps): Promise<AttemptResult | Refused> {
	const { db, clock, slot } = deps;
	const run = startRun(db, clock, slot);
	if ('refused' in run) return run;
	const has = pointsOf(db, slot);
	const missing = inAttemptOrder(points, slot, run.attempt).filter((p) => !has.has(p.dist_code));
	const deadline = new Date(run.startedAt.getTime() + ATTEMPT_DEADLINE_MS);
	const harvest = await fetchPoints(deps, missing, deadline);
	const slotPoints = points.length - missing.length + harvest.fetched.length;
	return finishRun(deps, run, harvest, slotPoints);
}

/**
 * Asks TMD for its range, then for today to two days ahead of each Point. Today is the slot's day.
 * A Point with a failed request, or with no hour at all in its answers, is left out whole: it keeps
 * its old values and its age.
 */
async function fetchPoints(
	{ tmd, clock, slot }: HourlyFetchDeps,
	missing: Point[],
	deadline: Date
): Promise<Harvest> {
	const ask = asker(clock, deadline);
	const harvest: Harvest = { fetched: [], failures: [], stoppedBy: null };
	const fail = (what: string, { message, stop }: GaveUp) => {
		harvest.failures.push(`${what}: ${message}`);
		harvest.stoppedBy = stop;
		console.log(`fetch: ${what}: ${message}`);
	};

	const available = await ask(() => tmd.availableRange(deadline));
	if (available.kind === 'gave-up') {
		fail('available range', available);
		return harvest;
	}
	const requests = planRequests(available.range, slot);
	if (requests.length === 0) {
		fail('available range', gaveUp('TMD has nothing for today or the next two days'));
		return harvest;
	}

	const fetchPoint = async (point: Point): Promise<TmdHour[] | GaveUp> => {
		const hours: TmdHour[] = [];
		for (const request of requests) {
			const answer = await ask(() => tmd.hourly(point, request, deadline));
			if (answer.kind === 'gave-up') return answer;
			hours.push(...answer.hours);
		}
		return hours.length > 0 ? hours : gaveUp('TMD sent no hours');
	};
	for (const point of missing) {
		const hours = await fetchPoint(point);
		if (Array.isArray(hours)) {
			harvest.fetched.push({ point, hours, fetchedAt: clock.now() });
		} else {
			fail(`point ${point.dist_code}`, hours);
			if (hours.stop !== null) break;
		}
	}
	return harvest;
}

export type GaveUp = { kind: 'gave-up'; message: string; stop: AttemptStop | null };

export const gaveUp = (message: string, stop: AttemptStop | null = null): GaveUp => ({
	kind: 'gave-up',
	message,
	stop
});

const isProblem = (answer: object): answer is RequestProblem => 'message' in answer;

/**
 * Asks until the provider answers or the request is given up, waiting out the 429s of the whole
 * attempt.
 */
export function asker(clock: Clock, deadline: Date) {
	let waits = 0;
	return async <A extends { kind: string }>(
		request: () => Promise<A>
	): Promise<Exclude<A, RequestProblem> | GaveUp> => {
		for (;;) {
			const answer = await request();
			if (!isProblem(answer)) return answer as Exclude<A, RequestProblem>;
			const step = stepAfterProblem(answer, { waits, at: clock.now(), deadline });
			if (step.kind === 'give-up') return gaveUp(answer.message, step.stop);
			waits++;
			await clock.sleep(step.ms);
		}
	};
}

type StartedRun = { id: number; attempt: number; startedAt: Date };

/**
 * Records the slot's next attempt as an unfinished Fetch Run, or returns why the slot refuses it.
 * The clock is read and the rules are checked inside one write transaction, so two jobs never both
 * pass on the same attempts.
 */
function startRun(db: Db, clock: Clock, slot: Date): StartedRun | Refused {
	return db.transaction(
		(tx) => {
			const at = clock.now();
			const attempts = tx
				.select()
				.from(hourlyFetchRun)
				.where(eq(hourlyFetchRun.scheduledSlot, slot))
				.all();
			const next = nextAttempt(slot, attempts, at);
			if ('refused' in next) return { ...next, at, slotAttempts: attempts.length };
			const [{ id }] = tx
				.insert(hourlyFetchRun)
				.values({ scheduledSlot: slot, attempt: next.attempt, startedAt: at })
				.returning({ id: hourlyFetchRun.id })
				.all();
			return { id, attempt: next.attempt, startedAt: at };
		},
		{ behavior: 'immediate' }
	);
}

function pointsOf(db: Db, slot: Date): Set<string> {
	const rows = db
		.select({ pointId: pointFetch.pointId })
		.from(pointFetch)
		.where(eq(pointFetch.scheduledSlot, slot))
		.all();
	return new Set(rows.map((row) => row.pointId));
}

/**
 * Stores the fetched Points and the attempt's result in one transaction. An hour the answers hold
 * replaces the stored one, and every other hour stays. An attempt that outlived its lease, as when
 * its machine was suspended, stores nothing: a newer attempt may have stored newer values.
 */
function finishRun(
	{ db, clock, slot }: HourlyFetchDeps,
	{ id, attempt, startedAt }: StartedRun,
	{ fetched, failures, stoppedBy }: Harvest,
	slotPoints: number
): AttemptResult {
	return db.transaction(
		(tx) => {
			const finishedAt = clock.now();
			if (!holdsLease(startedAt, finishedAt)) {
				throw new Error(`fetch: run ${id} outlived its lease and stored nothing`);
			}
			for (const { point, hours, fetchedAt } of fetched) {
				tx.insert(pointHour)
					.values(hours.map((hour) => hourRow(point, hour)))
					.onConflictDoUpdate({
						target: [pointHour.pointId, pointHour.timeEpoch],
						set: { tempC: sql`excluded.temp_c`, humidity: sql`excluded.humidity` }
					})
					.run();
				tx.insert(pointFetch)
					.values({ pointId: point.dist_code, scheduledSlot: slot, fetchedAt })
					.onConflictDoUpdate({
						target: pointFetch.pointId,
						set: { scheduledSlot: slot, fetchedAt }
					})
					.run();
			}
			const result = {
				status: slotStatus(slotPoints, points.length),
				slotPoints,
				fetchedPoints: fetched.length,
				finishedAt
			};
			tx.update(hourlyFetchRun)
				.set({ ...result, error: errorSummary(failures, stoppedBy) })
				.where(eq(hourlyFetchRun.id, id))
				.run();
			return { id, attempt, stoppedBy, ...result };
		},
		{ behavior: 'immediate' }
	);
}

const hourRow = (point: Point, { timeEpoch, tempC, humidity }: TmdHour) => ({
	pointId: point.dist_code,
	timeEpoch,
	dateBkk: dateBkk(new Date(timeEpoch * 1000)),
	tempC,
	humidity
});

/** The attempt's last failure when it stopped early, else how many Points failed and the first. */
export function errorSummary(failures: string[], stoppedBy: AttemptStop | null): string | null {
	if (failures.length === 0) return null;
	if (stoppedBy !== null) return `stopped by ${stoppedBy}; ${failures.at(-1)}`;
	return `${failures.length} failed; first: ${failures[0]}`;
}
