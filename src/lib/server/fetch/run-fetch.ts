import { and, count, countDistinct, eq, gte, inArray, not } from 'drizzle-orm';
import { points, type Point } from '../../reference/index.ts';
import { addDays, dateBkk } from '../bangkok-time.ts';
import type { Clock } from '../clock.ts';
import type { Db } from '../db/client.ts';
import { fetchRun, forecastHour, historyHour, type FetchRunStatus } from '../db/schema.ts';
import { forecastCutoff, setFetchedSince } from '../forecast-set.ts';
import {
	attemptStatus,
	nextAttemptAt,
	ATTEMPT_DEADLINE_MS,
	MAX_ATTEMPTS,
	nextAttempt,
	nextPointStep,
	requestDelayMs,
	type AttemptRefusal,
	type AttemptStop
} from './policy.ts';
import type { WeatherHour, PointAnswer, WeatherApi } from './weatherapi.ts';

export type FetchRunResult = {
	id: number;
	attempt: number;
	status: FetchRunStatus;
	/** The Points in the slot's Forecast Set after this attempt. */
	forecastPoints: number;
	/** The Points this attempt fetched. */
	fetchedPoints: number;
	/** The Points whose complete history of yesterday this attempt got. */
	historyPoints: number;
	stoppedBy: AttemptStop | null;
	finishedAt: Date;
};

export type FetchDeps = {
	db: Db;
	weatherApi: WeatherApi;
	clock: Clock;
	slot: Date;
	forecastDays: number;
};

/**
 * The fetch job for a Scheduled Slot: attempts until the slot's Forecast Set is complete, the
 * quota stops it, or the retries run out (see nextAttemptAt), waiting on the clock in between.
 * It stops without calling WeatherAPI when the slot refuses an attempt (see nextAttempt): no
 * attempt left, outside the hour, or another job's attempt still running. It logs the refusal in
 * one line. It returns its attempts, none when the slot refused the first, and the refusal that
 * ended it, if one did. `onAttempt` sees each attempt as it ends.
 */
export async function runFetchJob(
	deps: FetchDeps,
	onAttempt: (result: FetchRunResult) => void = () => {}
): Promise<FetchJob> {
	const { slot, clock } = deps;
	const attempts: FetchRunResult[] = [];
	for (;;) {
		const outcome = await runFetch(deps);
		if ('refused' in outcome) {
			console.log(refusalLine(slot, outcome));
			return { attempts, refused: outcome };
		}
		attempts.push(outcome);
		onAttempt(outcome);
		const next = nextAttemptAt({ slot, ...outcome });
		if (next === null) return { attempts, refused: null };
		await clock.sleep(next.getTime() - clock.now().getTime());
	}
}

/** A refused attempt, with the instant the slot refused it. */
export type Refused = AttemptRefusal & { at: Date };

export type FetchJob = { attempts: FetchRunResult[]; refused: Refused | null };

/**
 * Whether the fetch entry exits 1: only a job that ran the slot's last attempt reports it, when
 * that attempt failed. A job that the slot turned away exits 0 even after a failed attempt of its
 * own, because another job's attempt is running or has the slot's result (the owner's rule on #39).
 */
export function jobFailed(job: FetchJob): boolean {
	return job.refused === null && job.attempts.at(-1)?.status === 'failed';
}

function refusalLine(slot: Date, refusal: Refused): string {
	const when = `the slot ${slot.toISOString()} at ${refusal.at.toISOString()}`;
	switch (refusal.refused) {
		case 'outside-window':
			return `fetch: no attempt left for ${when}: outside the hour after the slot`;
		case 'no-attempt-left':
			return `fetch: no attempt left for ${when}: it had ${MAX_ATTEMPTS} attempts`;
		case 'busy':
			return `fetch: no attempt for ${when}: attempt ${refusal.attempt}, started at ${refusal.startedAt.toISOString()}, has not finished`;
	}
}

/**
 * Paces one job's requests and waits out its 429s, counting both over the whole job. The returned
 * function asks until the answer is not a 429 to wait on. It returns null, asking nothing, once
 * `deadline` (epoch milliseconds) has passed.
 */
export function pacedAsk(clock: Clock, deadline = Infinity) {
	let rateLimitWaits = 0;
	let lastRequestAt: Date | null = null;
	return async (request: () => Promise<PointAnswer>) => {
		const once = async () => {
			await clock.sleep(requestDelayMs(lastRequestAt, clock.now()));
			if (clock.now().getTime() >= deadline) return null;
			lastRequestAt = clock.now();
			return request();
		};
		let answer = await once();
		if (answer === null) return null;
		let step = nextPointStep(answer, rateLimitWaits);
		while (step.kind === 'wait-and-ask-again') {
			await clock.sleep(step.ms);
			rateLimitWaits++;
			answer = await once();
			if (answer === null) return null;
			step = nextPointStep(answer, rateLimitWaits);
		}
		return { answer, step };
	};
}

/** A complete history day: every hour of one Asia/Bangkok calendar day, which has no DST. */
export const HOURS_PER_DAY = 24;

/** What a count of stored Points goes by: a database may hold rows of Points no longer fetched. */
const currentPointIds = points.map((point) => point.dist_code);

type PointHours = { point: Point; hours: WeatherHour[] };

/**
 * One attempt of the fetch job for a Scheduled Slot, when the slot lets it start (see startRun);
 * otherwise it returns the refusal and calls nothing. It requests the forecast (today plus
 * `forecastDays` days) of each Point that is not yet in the slot's Forecast Set, then yesterday's
 * history of each Point whose yesterday is not yet complete in `history_hour`, at most 10
 * requests a second in all. A history answer that lacks an hour of yesterday is dropped, for a
 * later attempt or slot to ask again. Then, in one transaction, it deletes every expired Forecast
 * Set, adds the forecast hours to the set and the history hours to `history_hour`, and records
 * the attempt as a Fetch Run. A Point that fails is logged to stdout and left for the next attempt.
 * A request that hangs fails after REQUEST_TIMEOUT_MS. A quota, rate-limit or deadline stop (ATTEMPT_DEADLINE_MS after the attempt started) ends the attempt's requests, history included. The status describes
 * the Forecast Set only: a quota stop in history is recorded in the error and ends the slot, but
 * never makes the attempt failed.
 */
export async function runFetch(deps: FetchDeps): Promise<FetchRunResult | Refused> {
	const { db, weatherApi, clock, slot, forecastDays } = deps;
	const run = startRun(db, slot, clock.now());
	if ('refused' in run) return run;
	const inSet = pointsInSet(db, slot);
	const pending = points.filter((point) => !inSet.has(point.dist_code));
	const yesterday = addDays(dateBkk(slot), -1);

	const forecastFetched: PointHours[] = [];
	const historyFetched: PointHours[] = [];
	const errors = { forecast: [] as string[], history: [] as string[] };
	const deadline = run.startedAt.getTime() + ATTEMPT_DEADLINE_MS;
	const ask = pacedAsk(clock, deadline);
	/**
	 * Asks each Point in turn. `keep` takes the hours of an answer and names what is wrong with them,
	 * or null. A failure is logged and left for a later attempt; a stop ends the requests.
	 */
	const askEach = async (
		kind: keyof typeof errors,
		targets: Point[],
		request: (point: Point) => Promise<PointAnswer>,
		label: (point: Point) => string,
		keep: (point: Point, hours: WeatherHour[]) => string | null
	): Promise<AttemptStop | null> => {
		for (const point of targets) {
			const asked = await ask(() => request(point));
			if (asked === null) {
				console.log(`fetch: ${label(point)}: not asked, the attempt passed its deadline`);
				return 'deadline';
			}
			const { answer, step } = asked;
			const problem = answer.kind === 'hours' ? keep(point, answer.hours) : answer.message;
			if (problem === null) continue;
			const message = `${label(point)}: ${problem}`;
			console.log(`fetch: ${message}`);
			errors[kind].push(message);
			if (step.kind === 'stop-attempt') return step.stop;
		}
		return null;
	};

	const forecastStop = await askEach(
		'forecast',
		pending,
		(point) => weatherApi.forecast(point, 1 + forecastDays),
		(point) => `point ${point.dist_code}`,
		(point, hours) => {
			forecastFetched.push({ point, hours });
			return null;
		}
	);
	const complete = pointsWithCompleteHistory(db, yesterday);
	const historyStop =
		forecastStop ??
		(await askEach(
			'history',
			points.filter((point) => !complete.has(point.dist_code)),
			(point) => weatherApi.history(point, yesterday),
			(point) => `history point ${point.dist_code} of ${yesterday}`,
			(point, hours) => {
				const day = hoursOf(hours, yesterday);
				if (day.length < HOURS_PER_DAY) return `${day.length} of ${HOURS_PER_DAY} hours, dropped`;
				historyFetched.push({ point, hours: day });
				return null;
			}
		));
	const stoppedBy = forecastStop ?? historyStop;

	const finishedAt = clock.now();
	const outcome = db.transaction(
		(tx) => {
			tx.delete(forecastHour)
				.where(inArray(forecastHour.scheduledSlot, expiredSets(tx, finishedAt)))
				.run();
			for (const { point, hours } of forecastFetched) {
				tx.insert(forecastHour)
					.values(
						hours.map((hour) => ({ ...hourRow(point, run.startedAt, hour), scheduledSlot: slot }))
					)
					.onConflictDoNothing()
					.run();
			}
			for (const { point, hours } of historyFetched) {
				tx.insert(historyHour)
					.values(hours.map((hour) => hourRow(point, run.startedAt, hour)))
					.onConflictDoNothing()
					.run();
			}
			const [{ setPoints }] = tx
				.select({ setPoints: countDistinct(forecastHour.pointId) })
				.from(forecastHour)
				.where(
					and(eq(forecastHour.scheduledSlot, slot), inArray(forecastHour.pointId, currentPointIds))
				)
				.all();
			// The status describes the Forecast Set, so only a quota stop in the forecasts makes it failed.
			const status = attemptStatus({
				setPoints,
				totalPoints: points.length,
				stoppedBy: forecastStop
			});
			tx.update(fetchRun)
				.set({
					status,
					finishedAt,
					forecastPoints: setPoints,
					fetchedPoints: forecastFetched.length,
					historyPoints: historyFetched.length,
					error: errorSummary(errors, stoppedBy)
				})
				.where(eq(fetchRun.id, run.id))
				.run();
			return { setPoints, status };
		},
		{ behavior: 'immediate' }
	);
	return {
		id: run.id,
		attempt: run.attempt,
		status: outcome.status,
		forecastPoints: outcome.setPoints,
		fetchedPoints: forecastFetched.length,
		historyPoints: historyFetched.length,
		stoppedBy,
		finishedAt
	};
}

function errorSummary(
	errors: { forecast: string[]; history: string[] },
	stoppedBy: AttemptStop | null
): string | null {
	const last = [...errors.forecast, ...errors.history].at(-1);
	if (stoppedBy === 'quota') return `quota exceeded, attempt stopped; ${last}`;
	if (stoppedBy === 'rate-limit') return `rate limited, attempt stopped; ${last}`;
	if (stoppedBy === 'deadline') {
		return `deadline passed, attempt stopped${last === undefined ? '' : `; ${last}`}`;
	}
	const parts = [
		errors.forecast.length &&
			`${errors.forecast.length} points failed; first: ${errors.forecast[0]}`,
		errors.history.length &&
			`${errors.history.length} history points failed; first: ${errors.history[0]}`
	].filter(Boolean);
	return parts.length ? parts.join('; ') : null;
}

/** The distinct hours of `date` (Asia/Bangkok) in an answer, which may hold other days too. */
export function hoursOf(hours: WeatherHour[], date: string): WeatherHour[] {
	const byEpoch = new Map<number, WeatherHour>();
	for (const hour of hours) {
		if (dateBkk(new Date(hour.timeEpoch * 1000)) === date) byEpoch.set(hour.timeEpoch, hour);
	}
	return [...byEpoch.values()];
}

/** The current Points whose `date` holds every hour in `history_hour`. History is never asked for them again. */
export function pointsWithCompleteHistory(db: Db, date: string): Set<string> {
	return new Set(
		db
			.select({ pointId: historyHour.pointId })
			.from(historyHour)
			.where(and(eq(historyHour.dateBkk, date), inArray(historyHour.pointId, currentPointIds)))
			.groupBy(historyHour.pointId)
			.having(gte(count(), HOURS_PER_DAY))
			.all()
			.map((row) => row.pointId)
	);
}

function pointsInSet(db: Db, slot: Date): Set<string> {
	return new Set(
		db
			.selectDistinct({ pointId: forecastHour.pointId })
			.from(forecastHour)
			.where(eq(forecastHour.scheduledSlot, slot))
			.all()
			.map((row) => row.pointId)
	);
}

/** The slots whose Forecast Set has expired at `now`: its oldest fetch is over 24 hours old. */
function expiredSets(db: Pick<Db, 'select'>, now: Date) {
	return db
		.select({ scheduledSlot: forecastHour.scheduledSlot })
		.from(forecastHour)
		.groupBy(forecastHour.scheduledSlot)
		.having(not(setFetchedSince(forecastCutoff(now))));
}

/**
 * Records the slot's next attempt as an unfinished Fetch Run, or returns why the slot refuses it.
 * The check and the insert share one write transaction, so two jobs cannot both pass on the same
 * attempts.
 */
function startRun(db: Db, slot: Date, startedAt: Date) {
	return db.transaction(
		(tx) => {
			const attempts = tx
				.select({
					attempt: fetchRun.attempt,
					startedAt: fetchRun.startedAt,
					status: fetchRun.status
				})
				.from(fetchRun)
				.where(eq(fetchRun.scheduledSlot, slot))
				.all()
				.map((row) => ({ ...row, finished: row.status !== null }));
			const next = nextAttempt(slot, attempts, startedAt);
			if ('refused' in next) return { ...next, at: startedAt };
			const { attempt } = next;
			const [{ id }] = tx
				.insert(fetchRun)
				.values({ scheduledSlot: slot, attempt, startedAt })
				.returning({ id: fetchRun.id })
				.all();
			return { id, attempt, startedAt };
		},
		{ behavior: 'immediate' }
	);
}

/**
 * The row of an hour at a Point, without the forecast's slot. Its `fetchedAt` is the start of the
 * attempt that fetched it: never later than the real fetch, so a forecast hour expires no later
 * than the terms allow.
 */
export function hourRow(point: Point, fetchedAt: Date, hour: WeatherHour) {
	return {
		pointId: point.dist_code,
		timeEpoch: hour.timeEpoch,
		dateBkk: dateBkk(new Date(hour.timeEpoch * 1000)),
		fetchedAt,
		tempC: hour.tempC,
		humidity: hour.humidity,
		heatindexC: hour.heatindexC
	};
}
