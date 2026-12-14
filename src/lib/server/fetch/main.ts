import { scheduledSlotAt } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { databasePath, openDb } from '../db/client.ts';
import { forecastDaysFromEnv } from '../forecast-days.ts';
import { jobFailed, runFetchJob } from './run-fetch.ts';
import { weatherApiFromEnv } from './weatherapi.ts';

const db = openDb(databasePath());
const weatherApi = weatherApiFromEnv();

const clock = clockFromEnv();
const slot = scheduledSlotAt(clock.now());
const job = await runFetchJob(
	{
		db,
		weatherApi,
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
