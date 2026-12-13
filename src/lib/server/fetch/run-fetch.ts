import { count, countDistinct, eq, inArray, not } from 'drizzle-orm';
import { points, type Point } from '../../reference/index.ts';
import { dateBkk } from '../bangkok-time.ts';
import type { Clock } from '../clock.ts';
import type { Db } from '../db/client.ts';
import { fetchRun, forecastHour, type FetchRunStatus } from '../db/schema.ts';
import { forecastCutoff, setFetchedSince } from '../forecast-set.ts';
import {
	attemptStatus,
	nextAttemptAt,
	mayStartAttempt,
	nextPointStep,
	requestDelayMs,
	type AttemptStop
} from './policy.ts';
import type { ForecastHour, PointAnswer, WeatherApi } from './weatherapi.ts';

export type FetchRunResult = {
	id: number;
	attempt: number;
	status: FetchRunStatus;
	/** The Points in the slot's Forecast Set after this attempt. */
	forecastPoints: number;
	/** The Points this attempt fetched. */
	fetchedPoints: number;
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
 * It makes no attempt at all when the slot has no attempt left (see mayStartAttempt), and then
 * returns an empty list. `onAttempt` sees each attempt as it ends.
 */
export async function runFetchJob(
	deps: FetchDeps,
	onAttempt: (result: FetchRunResult) => void = () => {}
): Promise<FetchRunResult[]> {
	const { db, slot, clock } = deps;
	const results: FetchRunResult[] = [];
	if (!mayStartAttempt({ slot, attempt: attemptsOf(db, slot) + 1, at: clock.now() })) {
		return results;
	}
	for (;;) {
		const result = await runFetch(deps);
		results.push(result);
		onAttempt(result);
		const next = nextAttemptAt({ slot: deps.slot, ...result });
		if (next === null) return results;
		await deps.clock.sleep(next.getTime() - deps.clock.now().getTime());
	}
}

/**
 * One attempt of the fetch job for a Scheduled Slot. It requests the forecast (today plus
 * `forecastDays` days) of each Point that is not yet in the slot's Forecast Set, at most 10
 * requests a second. Then, in one transaction, it deletes every expired Forecast Set, adds the hours
 * it got to the set, and records the attempt as a Fetch Run. A Point that fails is logged to
 * stdout and left for the next attempt.
 */
export async function runFetch(deps: FetchDeps): Promise<FetchRunResult> {
	const { db, weatherApi, clock, slot, forecastDays } = deps;
	const run = startRun(db, slot, clock.now());
	const inSet = pointsInSet(db, slot);
	const pending = points.filter((point) => !inSet.has(point.dist_code));

	const fetched: { point: Point; hours: ForecastHour[] }[] = [];
	const errors: string[] = [];
	let stoppedBy: AttemptStop | null = null;
	let rateLimitWaits = 0;
	let lastRequestAt: Date | null = null;
	const ask = async (point: Point): Promise<PointAnswer> => {
		await clock.sleep(requestDelayMs(lastRequestAt, clock.now()));
		lastRequestAt = clock.now();
		return weatherApi.forecast(point, 1 + forecastDays);
	};

	for (const point of pending) {
		let answer = await ask(point);
		let step = nextPointStep(answer, rateLimitWaits);
		while (step.kind === 'wait-and-ask-again') {
			await clock.sleep(step.ms);
			rateLimitWaits++;
			answer = await ask(point);
			step = nextPointStep(answer, rateLimitWaits);
		}
		if (answer.kind === 'forecast') {
			fetched.push({ point, hours: answer.hours });
			continue;
		}
		const message = `point ${point.dist_code}: ${answer.message}`;
		console.log(`fetch: ${message}`);
		errors.push(message);
		if (step.kind === 'stop-attempt') {
			stoppedBy = step.stop;
			break;
		}
	}

	const finishedAt = clock.now();
	const outcome = db.transaction(
		(tx) => {
			tx.delete(forecastHour)
				.where(inArray(forecastHour.scheduledSlot, expiredSets(tx, finishedAt)))
				.run();
			for (const { point, hours } of fetched) {
				tx.insert(forecastHour)
					.values(hours.map((hour) => forecastRow(point, slot, run.startedAt, hour)))
					.onConflictDoNothing()
					.run();
			}
			const [{ setPoints }] = tx
				.select({ setPoints: countDistinct(forecastHour.pointId) })
				.from(forecastHour)
				.where(eq(forecastHour.scheduledSlot, slot))
				.all();
			const status = attemptStatus({ setPoints, totalPoints: points.length, stoppedBy });
			tx.update(fetchRun)
				.set({
					status,
					finishedAt,
					forecastPoints: setPoints,
					fetchedPoints: fetched.length,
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
		fetchedPoints: fetched.length,
		stoppedBy,
		finishedAt
	};
}

function errorSummary(errors: string[], stoppedBy: AttemptStop | null): string | null {
	if (stoppedBy === 'quota') return `quota exceeded, attempt stopped; ${errors.at(-1)}`;
	if (stoppedBy === 'rate-limit') return `rate limited, attempt stopped; ${errors.at(-1)}`;
	return errors.length ? `${errors.length} points failed; first: ${errors[0]}` : null;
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

function attemptsOf(db: Pick<Db, 'select'>, slot: Date): number {
	const [{ attempts }] = db
		.select({ attempts: count() })
		.from(fetchRun)
		.where(eq(fetchRun.scheduledSlot, slot))
		.all();
	return attempts;
}

function startRun(db: Db, slot: Date, startedAt: Date) {
	return db.transaction(
		(tx) => {
			const attempt = attemptsOf(tx, slot) + 1;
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
 * An hour's `fetchedAt` is the start of the attempt that fetched it: never later than the real
 * fetch, so the hour expires no later than the terms allow.
 */
function forecastRow(point: Point, slot: Date, fetchedAt: Date, hour: ForecastHour) {
	return {
		pointId: point.dist_code,
		timeEpoch: hour.timeEpoch,
		dateBkk: dateBkk(new Date(hour.timeEpoch * 1000)),
		fetchedAt,
		scheduledSlot: slot,
		tempC: hour.tempC,
		humidity: hour.humidity,
		heatindexC: hour.heatindexC
	};
}
