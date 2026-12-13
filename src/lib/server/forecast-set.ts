import { gt, max } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { forecastHour } from './db/schema.ts';

/** WeatherAPI terms allow showing a forecast for 24 hours after it was fetched. */
export const FORECAST_TTL_MS = 24 * 60 * 60 * 1000;

export type ForecastSet = { fetchedAt: Date };

/** The newest forecast set that has not expired, or null when there is none to show. */
export function latestForecastSet(db: Db, now: () => Date): ForecastSet | null {
	const oldestAllowed = new Date(now().getTime() - FORECAST_TTL_MS);
	const [row] = db
		.select({ fetchedAt: max(forecastHour.fetchedAt) })
		.from(forecastHour)
		.where(gt(forecastHour.fetchedAt, oldestAllowed))
		.all();
	return row?.fetchedAt ? { fetchedAt: row.fetchedAt } : null;
}
