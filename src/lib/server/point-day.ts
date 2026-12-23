import { heatIndexC } from '../heat-index.ts';

/** A Point's forecast may be shown up to and including this long after its last fetch. */
export const POINT_TTL_MS = 24 * 60 * 60 * 1000;

/** The highest values of one Point's day, unrounded. */
export type DayHighs = { dailyMaxHeatIndex: number; maxTempC: number };

/**
 * A Point's day is complete when it holds every one of these hours, 10:00 to 18:00 Asia/Bangkok: the
 * hottest hours are among them, so a day that lacks one could read too low.
 */
export const MIDDAY_HOURS: ReadonlySet<number> = new Set([10, 11, 12, 13, 14, 15, 16, 17, 18]);
export const LAST_MIDDAY_HOUR = 18;

/** The highest values over every hour of the day that is held, the ones outside midday included. */
export const highsOf = (hours: { tempC: number; humidity: number }[]): DayHighs => ({
	dailyMaxHeatIndex: Math.max(...hours.map((hour) => heatIndexC(hour.tempC, hour.humidity))),
	maxTempC: Math.max(...hours.map((hour) => hour.tempC))
});
