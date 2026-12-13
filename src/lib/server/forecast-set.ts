import { desc, gte, min } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { forecastHour } from './db/schema.ts';

/** WeatherAPI terms allow showing a forecast for 24 hours after it was fetched. */
export const FORECAST_TTL_MS = 24 * 60 * 60 * 1000;

/** Forecast hours fetched before this instant are expired at `now`: never shown, and deleted. */
export function forecastCutoff(now: Date): Date {
	return new Date(now.getTime() - FORECAST_TTL_MS);
}

/**
 * A Forecast Set is identified by its Scheduled Slot: the retries of one slot add to the same set.
 * `fetchedAt` is the oldest fetch among its hours that have not expired, so the set's age is never
 * understated. `expiresAt` is when those oldest hours expire, so from then on the set shows fewer
 * Points or none.
 */
export type ForecastSet = { scheduledSlot: Date; fetchedAt: Date; expiresAt: Date };

/**
 * The Forecast Set of the latest Scheduled Slot among the forecast hours that have not expired, or
 * null when there is none to show.
 */
export function latestForecastSet(db: Db, now: () => Date): ForecastSet | null {
	const [row] = db
		.select({
			scheduledSlot: forecastHour.scheduledSlot,
			fetchedAt: min(forecastHour.fetchedAt)
		})
		.from(forecastHour)
		.where(gte(forecastHour.fetchedAt, forecastCutoff(now())))
		.groupBy(forecastHour.scheduledSlot)
		.orderBy(desc(forecastHour.scheduledSlot))
		.limit(1)
		.all();
	if (!row?.fetchedAt) return null;
	return {
		scheduledSlot: row.scheduledSlot,
		fetchedAt: row.fetchedAt,
		expiresAt: new Date(row.fetchedAt.getTime() + FORECAST_TTL_MS)
	};
}
