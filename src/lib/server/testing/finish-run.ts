import { and, eq, inArray, sql } from 'drizzle-orm';
import { points } from '../../reference/index.ts';
import type { Db } from '../db/client.ts';
import { hourlyFetchRun, pointFetch, pointHour } from '../db/schema.ts';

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
		const slotPoints = tx.$count(
			pointFetch,
			and(
				eq(pointFetch.scheduledSlot, scheduledSlot),
				inArray(
					pointFetch.pointId,
					points.map((point) => point.dist_code)
				)
			)
		);
		const attempts = tx.$count(hourlyFetchRun, eq(hourlyFetchRun.scheduledSlot, scheduledSlot));
		return tx
			.insert(hourlyFetchRun)
			.values({
				scheduledSlot,
				attempt: sql`${attempts} + 1`,
				startedAt: fetchedAt,
				finishedAt: fetchedAt,
				status: sql`iif(${slotPoints} = 0, 'failed', iif(${slotPoints} = ${points.length}, 'ok', 'partial'))`,
				slotPoints: sql`${slotPoints}`,
				fetchedPoints: fetched.length
			})
			.returning({ id: hourlyFetchRun.id })
			.get().id;
	});
}
