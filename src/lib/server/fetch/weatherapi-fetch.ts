import { eq, lt } from 'drizzle-orm';
import { points, type Point } from '../../reference/index.ts';
import { addDays, dateBkk, hourBkk } from '../bangkok-time.ts';
import type { Clock } from '../clock.ts';
import type { Db } from '../db/client.ts';
import { weatherapiFetchRun, weatherapiPointDay } from '../db/schema.ts';
import { highsOf, MIDDAY_HOURS, POINT_TTL_MS, type DayHighs } from '../point-day.ts';
import {
	asker,
	errorSummary,
	gaveUp,
	runSlotJob,
	type AttemptResult,
	type GaveUp,
	type HourlyFetchJob,
	type Refused
} from './hourly-fetch.ts';
import {
	holdsLease,
	inAttemptOrder,
	nextAttempt,
	slotStatus,
	type AttemptStop
} from './hourly-policy.ts';
import type { WeatherApi, WeatherApiHour } from './weatherapi.ts';

/** `api` is null when no key is set. */
export type WeatherApiFetchDeps = { db: Db; api: WeatherApi | null; clock: Clock; slot: Date };

/** Starts each log line of this job, which shares its output with the TMD job. */
export const LOG = 'fetch: weatherapi';

/**
 * An attempt sends no request from this long after its start. A healthy one takes well under a
 * minute, and the Dashboard Image waits for the fetch process, so a WeatherAPI that hangs must not
 * hold it for the 10 minutes a TMD attempt may take.
 */
const ATTEMPT_DEADLINE_MS = 2 * 60 * 1000;

/**
 * The requests a slot may send, whatever fails: the free plan's 100,000 a month over the 744 slots
 * of 31 days. WeatherAPI does not count a request it answers with 429, so neither does this.
 */
export const MAX_SLOT_REQUESTS = Math.floor(100_000 / (31 * 24));

/**
 * The WeatherAPI job for one hourly Scheduled Slot: the day after tomorrow for every Point, by the
 * rules on attempts of the TMD job (hourly-policy.ts) and with Fetch Runs of its own. It first deletes
 * the values over 24 hours old, whether or not it may fetch.
 */
export async function runWeatherApiJob(deps: WeatherApiFetchDeps): Promise<HourlyFetchJob | null> {
	const { db, api, clock } = deps;
	const oldest = new Date(clock.now().getTime() - POINT_TTL_MS);
	db.delete(weatherapiPointDay).where(lt(weatherapiPointDay.fetchedAt, oldest)).run();
	if (api === null) {
		console.log(`${LOG} WEATHERAPI_KEY is not set, so the day after tomorrow is not fetched`);
		return null;
	}
	return runSlotJob(deps, LOG, () => runAttempt({ ...deps, api }));
}

type AttemptDeps = WeatherApiFetchDeps & { api: WeatherApi };

type Harvest = {
	fetched: { point: Point; highs: DayHighs; fetchedAt: Date }[];
	failures: string[];
	stoppedBy: AttemptStop | null;
	requests: number;
};

async function runAttempt(deps: AttemptDeps): Promise<AttemptResult | Refused> {
	const run = startRun(deps);
	if ('refused' in run) return run;
	return finishRun(deps, run, await fetchPoints(deps, run));
}

/** Asks for the slot's day and the next two of each Point, and keeps the last. */
async function fetchPoints(
	{ api, clock, slot }: AttemptDeps,
	{ startedAt, missing, requests: maxRequests }: StartedRun
): Promise<Harvest> {
	const deadline = new Date(startedAt.getTime() + ATTEMPT_DEADLINE_MS);
	const ask = asker(clock, deadline);
	const date = dayAfterTomorrow(slot);
	const harvest: Harvest = { fetched: [], failures: [], stoppedBy: null, requests: 0 };
	for (const point of missing.slice(0, maxRequests)) {
		const answer = await ask(() => api.day(point, date, deadline));
		const highs = answer.kind === 'day' ? completeDay(answer.hours) : answer;
		if (!('stop' in highs)) {
			harvest.requests++;
			harvest.fetched.push({ point, highs, fetchedAt: clock.now() });
			continue;
		}
		// Only a request that was not sent ends an attempt by its deadline.
		if (highs.stop !== 'deadline') harvest.requests++;
		const failure = `point ${point.dist_code}: ${highs.message}`;
		harvest.failures.push(failure);
		harvest.stoppedBy = highs.stop;
		console.log(`${LOG} ${failure}`);
		if (highs.stop !== null) break;
	}
	return harvest;
}

const dayAfterTomorrow = (slot: Date) => addDays(dateBkk(slot), 2);

/** The highest values of a day that holds every midday hour: a day that lacks one could read too low. */
function completeDay(hours: WeatherApiHour[]): DayHighs | GaveUp {
	const held = new Set(hours.map((hour) => hourBkk(new Date(hour.timeEpoch * 1000))));
	const lacking = [...MIDDAY_HOURS].filter((hour) => !held.has(hour));
	if (lacking.length === 0) return highsOf(hours);
	return gaveUp(`WeatherAPI lacks ${lacking.map((hour) => `${hour}:00`).join(', ')}`);
}

type StartedRun = {
	id: number;
	attempt: number;
	startedAt: Date;
	/** The Points the slot lacks, in the order to ask for them. */
	missing: Point[];
	/** How many requests the attempt may send. */
	requests: number;
};

/**
 * Records the slot's next attempt with the requests it may send, or returns why the slot refuses it.
 * It checks and reserves inside one write transaction, so two jobs never share a request.
 */
function startRun({ db, clock, slot }: AttemptDeps): StartedRun | Refused {
	return db.transaction(
		(tx) => {
			const at = clock.now();
			const attempts = tx
				.select()
				.from(weatherapiFetchRun)
				.where(eq(weatherapiFetchRun.scheduledSlot, slot))
				.all();
			const refused = { at, slotAttempts: attempts.length };
			const next = nextAttempt(slot, attempts, at);
			if ('refused' in next) return { ...next, ...refused };
			const rows = tx
				.select({ pointId: weatherapiPointDay.pointId })
				.from(weatherapiPointDay)
				.where(eq(weatherapiPointDay.scheduledSlot, slot))
				.all();
			const has = new Set(rows.map((row) => row.pointId));
			const missing = inAttemptOrder(points, slot, next.attempt).filter(
				(point) => !has.has(point.dist_code)
			);
			const left = MAX_SLOT_REQUESTS - attempts.reduce((sum, run) => sum + run.requests, 0);
			const requests = Math.min(missing.length, left);
			if (requests <= 0) return { refused: 'no-request-left' as const, ...refused };
			const [{ id }] = tx
				.insert(weatherapiFetchRun)
				.values({ scheduledSlot: slot, attempt: next.attempt, startedAt: at, requests })
				.returning({ id: weatherapiFetchRun.id })
				.all();
			return { id, attempt: next.attempt, startedAt: at, missing, requests };
		},
		{ behavior: 'immediate' }
	);
}

/**
 * Stores the fetched Points and the attempt's result in one transaction, which the page's cache
 * relies on. An attempt that outlived its lease stores nothing, as in the TMD job.
 */
function finishRun(
	{ db, clock, slot }: AttemptDeps,
	{ id, attempt, startedAt, missing }: StartedRun,
	{ fetched, failures, stoppedBy, requests }: Harvest
): AttemptResult {
	return db.transaction(
		(tx) => {
			const finishedAt = clock.now();
			if (!holdsLease(startedAt, finishedAt)) {
				throw new Error(`run ${id} outlived its lease and stored nothing`);
			}
			for (const { point, highs, fetchedAt } of fetched) {
				const day = { dateBkk: dayAfterTomorrow(slot), ...highs, scheduledSlot: slot, fetchedAt };
				tx.insert(weatherapiPointDay)
					.values({ pointId: point.dist_code, ...day })
					.onConflictDoUpdate({ target: weatherapiPointDay.pointId, set: day })
					.run();
			}
			const slotPoints = points.length - missing.length + fetched.length;
			const result = {
				status: slotStatus(slotPoints, points.length),
				slotPoints,
				fetchedPoints: fetched.length,
				finishedAt
			};
			tx.update(weatherapiFetchRun)
				.set({ ...result, requests, error: errorSummary(failures, stoppedBy) })
				.where(eq(weatherapiFetchRun.id, id))
				.run();
			return { id, attempt, stoppedBy, ...result };
		},
		{ behavior: 'immediate' }
	);
}
