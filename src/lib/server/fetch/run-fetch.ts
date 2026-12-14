import { count, countDistinct, eq, gte, inArray, not } from 'drizzle-orm';
import { points, type Point } from '../../reference/index.ts';
import { addDays, dateBkk } from '../bangkok-time.ts';
import type { Clock } from '../clock.ts';
import type { Db } from '../db/client.ts';
import { fetchRun, forecastHour, historyHour, type FetchRunStatus } from '../db/schema.ts';
import { forecastCutoff, setFetchedSince } from '../forecast-set.ts';
import {
	attemptStatus,
	nextAttemptAt,
	mayStartAttempt,
	nextPointStep,
	requestDelayMs,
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

/** A complete history day: every hour of one Asia/Bangkok calendar day, which has no DST. */
const HOURS_PER_DAY = 24;

/**
 * One attempt of the fetch job for a Scheduled Slot. It requests the forecast (today plus
 * `forecastDays` days) of each Point that is not yet in the slot's Forecast Set, then yesterday's
 * history of each Point whose yesterday is not yet complete in `history_hour`, at most 10
 * requests a second in all. A history answer that lacks an hour of yesterday is dropped, for a
 * later attempt or slot to ask again. Then, in one transaction, it deletes every expired Forecast
 * Set, adds the forecast hours to the set and the history hours to `history_hour`, and records
 * the attempt as a Fetch Run. A Point that fails is logged to stdout and left for the next attempt.
 * A quota or rate-limit stop ends the attempt's requests, history included; history never makes
 * the attempt partial or failed by itself.
 */
export async function runFetch(deps: FetchDeps): Promise<FetchRunResult> {
	const { db, weatherApi, clock, slot, forecastDays } = deps;
	const run = startRun(db, slot, clock.now());
	const inSet = pointsInSet(db, slot);
	const pending = points.filter((point) => !inSet.has(point.dist_code));
	const yesterday = addDays(dateBkk(slot), -1);

	const fetched: { point: Point; hours: WeatherHour[] }[] = [];
	const recorded: { point: Point; hours: WeatherHour[] }[] = [];
	const errors = { forecast: [] as string[], history: [] as string[] };
	let stoppedBy: AttemptStop | null = null;
	let rateLimitWaits = 0;
	let lastRequestAt: Date | null = null;
	/** Asks until the answer is not a 429 to wait on, pacing every request of the attempt. */
	const ask = async (request: () => Promise<PointAnswer>) => {
		const once = async () => {
			await clock.sleep(requestDelayMs(lastRequestAt, clock.now()));
			lastRequestAt = clock.now();
			return request();
		};
		let answer = await once();
		let step = nextPointStep(answer, rateLimitWaits);
		while (step.kind === 'wait-and-ask-again') {
			await clock.sleep(step.ms);
			rateLimitWaits++;
			answer = await once();
			step = nextPointStep(answer, rateLimitWaits);
		}
		return { answer, step };
	};
	const fail = (kind: keyof typeof errors, message: string) => {
		console.log(`fetch: ${message}`);
		errors[kind].push(message);
	};

	for (const point of pending) {
		const { answer, step } = await ask(() => weatherApi.forecast(point, 1 + forecastDays));
		if (answer.kind === 'hours') {
			fetched.push({ point, hours: answer.hours });
			continue;
		}
		fail('forecast', `point ${point.dist_code}: ${answer.message}`);
		if (step.kind === 'stop-attempt') {
			stoppedBy = step.stop;
			break;
		}
	}

	if (stoppedBy === null) {
		const complete = pointsWithCompleteHistory(db, yesterday);
		for (const point of points.filter((p) => !complete.has(p.dist_code))) {
			const { answer, step } = await ask(() => weatherApi.history(point, yesterday));
			const what = `history point ${point.dist_code} of ${yesterday}`;
			if (answer.kind === 'hours') {
				const day = hoursOf(answer.hours, yesterday);
				if (day.length >= HOURS_PER_DAY) recorded.push({ point, hours: day });
				else fail('history', `${what}: ${day.length} of ${HOURS_PER_DAY} hours, dropped`);
				continue;
			}
			fail('history', `${what}: ${answer.message}`);
			if (step.kind === 'stop-attempt') {
				stoppedBy = step.stop;
				break;
			}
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
			for (const { point, hours } of recorded) {
				tx.insert(historyHour)
					.values(hours.map((hour) => historyRow(point, run.startedAt, hour)))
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
					historyPoints: recorded.length,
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
		historyPoints: recorded.length,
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
	const parts = [
		errors.forecast.length &&
			`${errors.forecast.length} points failed; first: ${errors.forecast[0]}`,
		errors.history.length &&
			`${errors.history.length} history points failed; first: ${errors.history[0]}`
	].filter(Boolean);
	return parts.length ? parts.join('; ') : null;
}

/** The distinct hours of `date` (Asia/Bangkok) in an answer, which may hold other days too. */
function hoursOf(hours: WeatherHour[], date: string): WeatherHour[] {
	const byEpoch = new Map<number, WeatherHour>();
	for (const hour of hours) {
		if (dateBkk(new Date(hour.timeEpoch * 1000)) === date) byEpoch.set(hour.timeEpoch, hour);
	}
	return [...byEpoch.values()];
}

/** The Points whose `date` holds every hour in `history_hour`. History is never asked for them again. */
function pointsWithCompleteHistory(db: Db, date: string): Set<string> {
	return new Set(
		db
			.select({ pointId: historyHour.pointId })
			.from(historyHour)
			.where(eq(historyHour.dateBkk, date))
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
function forecastRow(point: Point, slot: Date, fetchedAt: Date, hour: WeatherHour) {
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

function historyRow(point: Point, fetchedAt: Date, hour: WeatherHour) {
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
