import { count, eq, sql } from 'drizzle-orm';
import { points, type Point } from '../../reference/index.ts';
import { dateBkk } from '../bangkok-time.ts';
import type { Db } from '../db/client.ts';
import { fetchRun, forecastHour } from '../db/schema.ts';
import type { ForecastHour, WeatherApi } from './weatherapi.ts';

export type FetchRunStatus = 'ok' | 'partial' | 'failed';

export type FetchRunResult = {
	id: number;
	attempt: number;
	status: FetchRunStatus;
	forecastPoints: number;
};

/**
 * One attempt of the fetch job for a Scheduled Slot: fetches the forecast of every Point (today
 * plus `forecastDays` days), stores its hours in the slot's Forecast Set and records the attempt
 * as a Fetch Run. A Point that fails is logged and left out; the others are still stored.
 */
export async function runFetch(deps: {
	db: Db;
	weatherApi: WeatherApi;
	now: () => Date;
	slot: Date;
	forecastDays: number;
}): Promise<FetchRunResult> {
	const { db, weatherApi, now, slot, forecastDays } = deps;
	const run = startRun(db, slot, now());

	let forecastPoints = 0;
	const errors: string[] = [];
	for (const point of points) {
		try {
			const hours = await weatherApi.forecast(point, 1 + forecastDays);
			storeForecast(db, point, slot, now(), hours);
			forecastPoints++;
		} catch (error) {
			const message = `point ${point.dist_code}: ${error instanceof Error ? error.message : String(error)}`;
			console.log(`fetch: ${message}`);
			errors.push(message);
		}
	}

	const status: FetchRunStatus =
		forecastPoints === points.length ? 'ok' : forecastPoints === 0 ? 'failed' : 'partial';
	db.update(fetchRun)
		.set({
			status,
			finishedAt: now(),
			forecastPoints,
			error: errors.length ? `${errors.length} points failed; first: ${errors[0]}` : null
		})
		.where(eq(fetchRun.id, run.id))
		.run();
	return { ...run, status, forecastPoints };
}

function startRun(db: Db, slot: Date, startedAt: Date) {
	return db.transaction(
		(tx) => {
			const [{ previous }] = tx
				.select({ previous: count() })
				.from(fetchRun)
				.where(eq(fetchRun.scheduledSlot, slot))
				.all();
			const attempt = previous + 1;
			const [{ id }] = tx
				.insert(fetchRun)
				.values({ scheduledSlot: slot, attempt, startedAt })
				.returning({ id: fetchRun.id })
				.all();
			return { id, attempt };
		},
		{ behavior: 'immediate' }
	);
}

function storeForecast(db: Db, point: Point, slot: Date, fetchedAt: Date, hours: ForecastHour[]) {
	db.insert(forecastHour)
		.values(
			hours.map((hour) => ({
				pointId: point.dist_code,
				timeEpoch: hour.timeEpoch,
				dateBkk: dateBkk(new Date(hour.timeEpoch * 1000)),
				fetchedAt,
				scheduledSlot: slot,
				tempC: hour.tempC,
				humidity: hour.humidity,
				heatindexC: hour.heatindexC
			}))
		)
		.onConflictDoUpdate({
			target: [forecastHour.scheduledSlot, forecastHour.pointId, forecastHour.timeEpoch],
			set: {
				dateBkk: sql`excluded.date_bkk`,
				fetchedAt: sql`excluded.fetched_at`,
				tempC: sql`excluded.temp_c`,
				humidity: sql`excluded.humidity`,
				heatindexC: sql`excluded.heatindex_c`
			}
		})
		.run();
}
