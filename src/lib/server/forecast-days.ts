/** Forecast days after today. WeatherAPI's Free plan allows 2; Starter allows 3. */
const DEFAULT_FORECAST_DAYS = 2;

/** The forecast days after today from FORECAST_DAYS, which the fetch job and the page both read. */
export function forecastDaysFromEnv(value = process.env.FORECAST_DAYS): number {
	if (!value) return DEFAULT_FORECAST_DAYS;
	const days = Number(value);
	if (!Number.isInteger(days) || days < 0) {
		throw new Error(`FORECAST_DAYS must be a whole number of days, got ${value}`);
	}
	return days;
}
