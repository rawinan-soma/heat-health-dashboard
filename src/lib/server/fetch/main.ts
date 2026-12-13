import { scheduledSlotAt } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { databasePath, openDb } from '../db/client.ts';
import { runFetchJob } from './run-fetch.ts';
import { createWeatherApi } from './weatherapi.ts';

const DEFAULT_FORECAST_DAYS = 2;
const WEATHERAPI_BASE_URL = 'https://api.weatherapi.com/v1';

const db = openDb(databasePath());
const key = process.env.WEATHERAPI_KEY;
if (!key) throw new Error('WEATHERAPI_KEY is not set');

const clock = clockFromEnv();
const slot = scheduledSlotAt(clock.now());
const results = await runFetchJob(
	{
		db,
		weatherApi: createWeatherApi({
			key,
			baseUrl: process.env.WEATHERAPI_BASE_URL || WEATHERAPI_BASE_URL
		}),
		clock,
		slot,
		forecastDays: forecastDays(process.env.FORECAST_DAYS)
	},
	(result) =>
		console.log(
			`fetch: run ${result.id} attempt ${result.attempt} ${result.status}, ${result.forecastPoints} points`
		)
);
if (results.length === 0) {
	console.log(
		`fetch: no attempt left for the slot ${slot.toISOString()} at ${clock.now().toISOString()}`
	);
}
if (results.at(-1)?.status === 'failed') process.exitCode = 1;

function forecastDays(value: string | undefined): number {
	if (!value) return DEFAULT_FORECAST_DAYS;
	const days = Number(value);
	if (!Number.isInteger(days) || days < 0) {
		throw new Error(`FORECAST_DAYS must be a whole number of days, got ${value}`);
	}
	return days;
}
