import { desc, gte, max } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { forecastHour } from './db/schema.ts';

/** WeatherAPI terms allow showing a forecast for 24 hours after it was fetched. */
export const FORECAST_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * A Forecast Set is identified by its Scheduled Slot: the retries of one slot add to the same set.
 * `fetchedAt` is the newest fetch in it.
 */
export type ForecastSet = { scheduledSlot: Date; fetchedAt: Date };

/**
 * The Forecast Set of the latest Scheduled Slot among the forecast hours fetched no more than 24
 * hours ago, or null when there is none to show.
 */
export function latestForecastSet(db: Db, now: () => Date): ForecastSet | null {
	const oldestAllowed = new Date(now().getTime() - FORECAST_TTL_MS);
	const [row] = db
		.select({ scheduledSlot: forecastHour.scheduledSlot, fetchedAt: max(forecastHour.fetchedAt) })
		.from(forecastHour)
		.where(gte(forecastHour.fetchedAt, oldestAllowed))
		.groupBy(forecastHour.scheduledSlot)
		.orderBy(desc(forecastHour.scheduledSlot))
		.limit(1)
		.all();
	return row?.fetchedAt ? { scheduledSlot: row.scheduledSlot, fetchedAt: row.fetchedAt } : null;
}
