const DEFAULT_FORECAST_DAYS = 2;
/** A fetch asks TMD for today and the next two days, so the page has no value for a later day. */
const MAX_FORECAST_DAYS = 2;

/** The forecast days after today from FORECAST_DAYS. A value the page cannot fill stops the start. */
export function forecastDaysFromEnv(env: Record<string, string | undefined> = process.env): number {
	const value = env.FORECAST_DAYS;
	if (!value) return DEFAULT_FORECAST_DAYS;
	const days = Number(value);
	if (!Number.isInteger(days) || days < 0 || days > MAX_FORECAST_DAYS) {
		throw new Error(
			`FORECAST_DAYS must be a whole number of days from 0 to ${MAX_FORECAST_DAYS}, got ${value}`
		);
	}
	return days;
}
