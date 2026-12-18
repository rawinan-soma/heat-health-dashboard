/**
 * `pnpm fetch:tmd`: runs the hourly fetch job for the Scheduled Slot of this hour. It exits 1 when
 * TMD refuses the token, or when the slot still has no Point after its last attempt and this job ran
 * that attempt (see jobFailed). Its output never holds the token.
 */
import { hourlySlotAt } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { databasePath, openDb } from '../db/client.ts';
import { jobFailed, runHourlyFetchJob } from './hourly-fetch.ts';
import { tmdApiFromEnv } from './tmd.ts';

const path = databasePath();
const clock = clockFromEnv();
const tmd = tmdApiFromEnv(clock);
// After the settings: opening the database migrates it, which can delete data.
const db = openDb(path);
const slot = hourlySlotAt(clock.now());
const job = await runHourlyFetchJob({ db, tmd, clock, slot });
if (jobFailed(job)) process.exitCode = 1;
