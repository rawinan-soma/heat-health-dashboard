import { inArray, not, sql, type SQL } from 'drizzle-orm';
import { points } from '../reference/index.ts';
import type { Db } from './db/client.ts';
import { forecastHour } from './db/schema.ts';

/** WeatherAPI terms allow showing a forecast for 24 hours after it was fetched. */
export const FORECAST_TTL_MS = 24 * 60 * 60 * 1000;

/** A forecast fetched before this instant has expired at `now`. */
export function forecastCutoff(now: Date): Date {
	return new Date(now.getTime() - FORECAST_TTL_MS);
}

/**
 * The Points of a WeatherAPI Forecast Set. A database may still hold rows of others, the 49 Bangkok
 * khet that were Points before #62.
 */
export const currentPointIds = points.map((point) => point.dist_code);

/**
 * When a slot's Forecast Set was fetched, for a query grouped by slot: the oldest fetch of its
 * current Points, so a retry never makes a set look newer. Null when the slot holds no current Point.
 */
const setFetchedAt: SQL<Date | null> =
	sql`min(${forecastHour.fetchedAt}) filter (where ${inArray(forecastHour.pointId, currentPointIds)})`.mapWith(
		forecastHour.fetchedAt
	);

/**
 * The slots to delete at `now`: those whose set has expired, and those that hold no current Point
 * and whose oldest row was fetched over 24 hours ago.
 */
export function expiredSlots(db: Pick<Db, 'select'>, now: Date) {
	const slotFetchedAt = sql`coalesce(${setFetchedAt}, min(${forecastHour.fetchedAt}))`;
	return db
		.select({ scheduledSlot: forecastHour.scheduledSlot })
		.from(forecastHour)
		.groupBy(forecastHour.scheduledSlot)
		.having(not(since(slotFetchedAt, forecastCutoff(now))));
}

/**
 * `fetched_at` holds whole seconds, so `instant` rounds up to a whole second: rounding down would
 * count a fetch up to 999 ms before `instant` as after it. An aggregate loses drizzle's Date mapping.
 */
function since(fetchedAt: SQL, instant: Date): SQL {
	return sql`${fetchedAt} >= ${Math.ceil(instant.getTime() / 1000)}`;
}
