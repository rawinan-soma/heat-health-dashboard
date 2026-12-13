import { scheduledSlotAt } from '../bangkok-time.ts';
import { databasePath, openDb } from '../db/client.ts';
import { runFetch } from './run-fetch.ts';
import { clockFromEnv } from '../clock.ts';
import { createWeatherApi } from './weatherapi.ts';

const DEFAULT_FORECAST_DAYS = 2;
const WEATHERAPI_BASE_URL = 'https://api.weatherapi.com/v1';

const db = openDb(databasePath());
const key = process.env.WEATHERAPI_KEY;
if (!key) throw new Error('WEATHERAPI_KEY is not set');

const now = clockFromEnv();
const result = await runFetch({
	db,
	weatherApi: createWeatherApi({
		key,
		baseUrl: process.env.WEATHERAPI_BASE_URL || WEATHERAPI_BASE_URL
	}),
	now,
	slot: scheduledSlotAt(now()),
	forecastDays: forecastDays(process.env.FORECAST_DAYS)
});
console.log(
	`fetch: run ${result.id} attempt ${result.attempt} ${result.status}, ${result.forecastPoints} points`
);
if (result.status === 'failed') process.exitCode = 1;

function forecastDays(value: string | undefined): number {
	if (!value) return DEFAULT_FORECAST_DAYS;
	const days = Number(value);
	if (!Number.isInteger(days) || days < 0) {
		throw new Error(`FORECAST_DAYS must be a whole number of days, got ${value}`);
	}
	return days;
}
