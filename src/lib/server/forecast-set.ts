import { desc, inArray, not, sql, type SQL } from 'drizzle-orm';
import { points } from '../reference/index.ts';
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
 * The Points a Forecast Set and a day of history are made of. A database may still hold rows of
 * others, the 49 Bangkok khet that were Points before #62.
 */
export const currentPointIds = points.map((point) => point.dist_code);

/**
 * A Forecast Set is identified by its Scheduled Slot: the retries of one slot add to the same set.
 * It is as old as the oldest fetch of its current Points, `fetchedAt`, and expires as a whole at
 * `expiresAt`, when that fetch is 24 hours old. A retry therefore never makes a set look newer, and
 * a set never shows some of its Points after others expired.
 */
export type ForecastSet = { scheduledSlot: Date; fetchedAt: Date; expiresAt: Date };

/**
 * When a slot's set was fetched, for a query grouped by slot: null when the slot holds no current
 * Point, so it has no set to show.
 */
const setFetchedAt: SQL<Date | null> =
	sql`min(${forecastHour.fetchedAt}) filter (where ${inArray(forecastHour.pointId, currentPointIds)})`.mapWith(
		forecastHour.fetchedAt
	);

/**
 * The Forecast Set of the latest Scheduled Slot, or null when it has expired or there is none.
 * An earlier set is never newer than the latest one, so it has expired too.
 */
export function latestForecastSet(db: Pick<Db, 'select'>, now: () => Date): ForecastSet | null {
	const [row] = db
		.select({ scheduledSlot: forecastHour.scheduledSlot, fetchedAt: setFetchedAt })
		.from(forecastHour)
		.groupBy(forecastHour.scheduledSlot)
		.having(since(setFetchedAt, forecastCutoff(now())))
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
