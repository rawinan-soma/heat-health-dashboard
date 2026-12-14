import { scheduledSlotAt } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { databasePath, openDb } from '../db/client.ts';
import { forecastDaysFromEnv } from '../forecast-days.ts';
import { jobFailed, runFetchJob } from './run-fetch.ts';
import { createWeatherApi } from './weatherapi.ts';

const WEATHERAPI_BASE_URL = 'https://api.weatherapi.com/v1';

const db = openDb(databasePath());
const key = process.env.WEATHERAPI_KEY;
if (!key) throw new Error('WEATHERAPI_KEY is not set');

const clock = clockFromEnv();
const slot = scheduledSlotAt(clock.now());
const job = await runFetchJob(
	{
		db,
		weatherApi: createWeatherApi({
			key,
			baseUrl: process.env.WEATHERAPI_BASE_URL || WEATHERAPI_BASE_URL
		}),
		clock,
		slot,
		forecastDays: forecastDaysFromEnv()
	},
	(result) =>
		console.log(
			`fetch: run ${result.id} attempt ${result.attempt} ${result.status}, ${result.forecastPoints} points, history of ${result.historyPoints} points`
		)
);
if (jobFailed(job)) process.exitCode = 1;
