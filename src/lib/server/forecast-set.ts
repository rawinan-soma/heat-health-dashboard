import { desc, min, sql, type SQL } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { forecastHour } from './db/schema.ts';

/** WeatherAPI terms allow showing a forecast for 24 hours after it was fetched. */
export const FORECAST_TTL_MS = 24 * 60 * 60 * 1000;

/** The last instant a forecast fetched at `fetchedAt` may be shown. */
export function forecastExpiry(fetchedAt: Date): Date {
	return new Date(fetchedAt.getTime() + FORECAST_TTL_MS);
}

/** A forecast fetched before this instant has expired at `now`. */
export function forecastCutoff(now: Date): Date {
	return new Date(now.getTime() - FORECAST_TTL_MS);
}

/**
 * A Forecast Set is identified by its Scheduled Slot: the retries of one slot add to the same set.
 * It is as old as its oldest fetch, `fetchedAt`, and expires as a whole at `expiresAt`, when that
 * fetch is 24 hours old. A retry therefore never makes a set look newer, and a set never shows
 * some of its Points after others expired.
 */
export type ForecastSet = { scheduledSlot: Date; fetchedAt: Date; expiresAt: Date };

/**
 * The Forecast Set of the latest Scheduled Slot, or null when it has expired or there is none.
 * An earlier set is never older than the latest one, so it has expired too.
 */
export function latestForecastSet(db: Pick<Db, 'select'>, now: () => Date): ForecastSet | null {
	const [row] = db
		.select({ scheduledSlot: forecastHour.scheduledSlot, fetchedAt: min(forecastHour.fetchedAt) })
		.from(forecastHour)
		.groupBy(forecastHour.scheduledSlot)
		.having(setFetchedSince(forecastCutoff(now())))
		.orderBy(desc(forecastHour.scheduledSlot))
		.limit(1)
		.all();
	if (!row?.fetchedAt) return null;
	return {
		scheduledSlot: row.scheduledSlot,
		fetchedAt: row.fetchedAt,
		expiresAt: forecastExpiry(row.fetchedAt)
	};
}

/**
 * True for a slot whose oldest fetch is at or after `instant`, for a query grouped by slot.
 * `fetched_at` holds whole seconds, so `instant` rounds up to a whole second: rounding down would
 * count a fetch up to 999 ms before `instant` as after it. An aggregate loses drizzle's Date mapping.
 */
export function setFetchedSince(instant: Date): SQL {
	return sql`min(${forecastHour.fetchedAt}) >= ${Math.ceil(instant.getTime() / 1000)}`;
}
