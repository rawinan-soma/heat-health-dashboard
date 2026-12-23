import { and, count, eq, inArray } from 'drizzle-orm';
import { points } from '../../reference/index.ts';
import type { Db } from '../db/client.ts';
import {
	hourlyFetchRun,
	pointFetch,
	pointHour,
	weatherapiFetchRun,
	weatherapiPointDay
} from '../db/schema.ts';
import type { DayHighs } from '../point-day.ts';
import { slotStatus } from '../fetch/hourly-policy.ts';

/** One hour of one Point: `hour` on `day`, Asia/Bangkok wall clock. */
export type Hour = { pointId: string; day: string; hour: number; tempC: number; humidity: number };

/**
 * Writes what the transaction that finishes a Fetch Run of `slot` writes: the hours, the last fetch
 * of each Point in `pointIds` (by default those with hours) and the next attempt of the slot with
 * its count of Points. Returns the run's id.
 */
export function finishRun(
	db: Db,
	run: { slot: Date; fetchedAt: Date; hours?: Hour[]; pointIds?: string[] }
): number {
	const { slot: scheduledSlot, fetchedAt, hours = [] } = run;
	const fetched = run.pointIds ?? [...new Set(hours.map((hour) => hour.pointId))];
	return db.transaction((tx) => {
		for (const { pointId, day, hour, tempC, humidity } of hours) {
			const at = new Date(`${day}T${String(hour).padStart(2, '0')}:00:00+07:00`);
			tx.insert(pointHour)
				.values({ pointId, timeEpoch: at.getTime() / 1000, dateBkk: day, tempC, humidity })
				.onConflictDoUpdate({
					target: [pointHour.pointId, pointHour.timeEpoch],
					set: { tempC, humidity }
				})
				.run();
		}
		for (const pointId of fetched) {
			tx.insert(pointFetch)
				.values({ pointId, scheduledSlot, fetchedAt })
				.onConflictDoUpdate({ target: pointFetch.pointId, set: { scheduledSlot, fetchedAt } })
				.run();
		}
		const [{ slotPoints }] = tx
			.select({ slotPoints: count() })
			.from(pointFetch)
			.where(
				and(
					eq(pointFetch.scheduledSlot, scheduledSlot),
					inArray(
						pointFetch.pointId,
						points.map((point) => point.dist_code)
					)
				)
			)
			.all();
		const [{ attempts }] = tx
			.select({ attempts: count() })
			.from(hourlyFetchRun)
			.where(eq(hourlyFetchRun.scheduledSlot, scheduledSlot))
			.all();
		return tx
			.insert(hourlyFetchRun)
			.values({
				scheduledSlot,
				attempt: attempts + 1,
				startedAt: fetchedAt,
				finishedAt: fetchedAt,
				status: slotStatus(slotPoints, points.length),
				slotPoints,
				fetchedPoints: fetched.length
			})
			.returning({ id: hourlyFetchRun.id })
			.get().id;
	});
}

/**
 * Writes what the transaction that finishes a WeatherAPI Fetch Run of `slot` writes: `highs` of `day`
 * for each Point in `pointIds`, all 77 by default, and the slot's next attempt.
 */
export function finishWeatherApiRun(
	db: Db,
	run: { slot: Date; fetchedAt: Date; day: string; highs: DayHighs; pointIds?: string[] }
) {
	const { slot: scheduledSlot, fetchedAt, day: dateBkk, highs } = run;
	const pointIds = run.pointIds ?? points.map((point) => point.dist_code);
	db.transaction((tx) => {
		const row = { dateBkk, ...highs, scheduledSlot, fetchedAt };
		for (const pointId of pointIds) {
			tx.insert(weatherapiPointDay)
				.values({ pointId, ...row })
				.onConflictDoUpdate({ target: weatherapiPointDay.pointId, set: row })
				.run();
		}
		const [{ attempts }] = tx
			.select({ attempts: count() })
			.from(weatherapiFetchRun)
			.where(eq(weatherapiFetchRun.scheduledSlot, scheduledSlot))
			.all();
		tx.insert(weatherapiFetchRun)
			.values({
				scheduledSlot,
				attempt: attempts + 1,
				startedAt: fetchedAt,
				finishedAt: fetchedAt,
				status: slotStatus(pointIds.length, points.length),
				slotPoints: pointIds.length,
				fetchedPoints: pointIds.length,
				requests: points.length
			})
			.run();
	});
}
