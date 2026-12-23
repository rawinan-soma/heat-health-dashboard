/**
 * `pnpm fetch:tmd`: runs the hourly fetch job for the Scheduled Slot of this hour, and beside it the
 * WeatherAPI job for the day after tomorrow. It exits 1 when TMD refuses the token, or when the slot
 * still has no Point after its last attempt and this job ran that attempt (see jobFailed). Nothing the
 * WeatherAPI job does changes TMD's values or the exit code. The output never holds the token or the
 * key.
 */
import { hourlySlotAt } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { databasePath, openDb } from '../db/client.ts';
import { jobFailed, runHourlyFetchJob } from './hourly-fetch.ts';
import { tmdApiFromEnv } from './tmd.ts';
import { LOG, runWeatherApiJob } from './weatherapi-fetch.ts';
import { weatherApiFromEnv } from './weatherapi.ts';

const path = databasePath();
const clock = clockFromEnv();
const tmd = tmdApiFromEnv(clock);
// After the settings: opening the database migrates it, which can delete data.
const db = openDb(path);
const slot = hourlySlotAt(clock.now());
// A clock of its own: on a stopped clock one job's waits would move the other's deadline.
const weatherApiClock = clockFromEnv();
const weatherApiJob = runWeatherApiJob({
	db,
	api: weatherApiFromEnv(weatherApiClock),
	clock: weatherApiClock,
	slot
}).catch((error) => console.log(`${LOG} stopped: ${error.message}`));
try {
	const job = await runHourlyFetchJob({ db, tmd, clock, slot });
	if (jobFailed(job)) process.exitCode = 1;
} finally {
	await weatherApiJob;
}
