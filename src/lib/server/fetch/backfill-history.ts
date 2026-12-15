/**
 * `pnpm backfill:history`: fills `history_hour` for the days the trend shows, which the fetch job
 * cannot do because it asks only for yesterday. The operator runs it by hand (docs/runbook.md).
 * Each Point's day is written as it arrives and a complete one is never asked again, so a run that
 * was stopped or had failures is finished by running it again. It records no Fetch Run. It exits 1
 * while any Point's day is still incomplete.
 */
import { points } from '../../reference/index.ts';
import { addDays, dateBkk } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { TREND_DAYS } from '../dashboard.ts';
import { databasePath, openDb } from '../db/client.ts';
import { historyHour } from '../db/schema.ts';
import {
	HOURS_PER_DAY,
	hourRow,
	hoursOf,
	pacedAsk,
	pointsWithCompleteHistory
} from './run-fetch.ts';
import { weatherApiFromEnv } from './weatherapi.ts';

const weatherApi = weatherApiFromEnv();
const db = openDb(databasePath());
const clock = clockFromEnv();
const ask = pacedAsk(clock);
const today = dateBkk(clock.now());
// Newest first: the WeatherAPI plan limits how far back history goes.
const dates = Array.from({ length: TREND_DAYS }, (_, i) => addDays(today, -1 - i));

/** Asks for every incomplete Point of `date`. Returns false when WeatherAPI refuses more requests. */
async function fillDay(date: string): Promise<boolean> {
	const complete = pointsWithCompleteHistory(db, date);
	for (const point of points.filter((p) => !complete.has(p.dist_code))) {
		const asked = await ask(() => weatherApi.history(point, date));
		if (asked === null) return false;
		const { answer, step } = asked;
		const label = `backfill: point ${point.dist_code} of ${date}`;
		if (answer.kind !== 'hours') {
			console.log(`${label}: ${answer.message}`);
			if (step.kind === 'stop-attempt') return false;
			continue;
		}
		const day = hoursOf(answer.hours, date);
		if (day.length < HOURS_PER_DAY) {
			console.log(`${label}: ${day.length} of ${HOURS_PER_DAY} hours, dropped`);
			continue;
		}
		const fetchedAt = clock.now();
		db.insert(historyHour)
			.values(day.map((hour) => hourRow(point, fetchedAt, hour)))
			.onConflictDoNothing()
			.run();
	}
	return true;
}

for (const date of dates) {
	if (!(await fillDay(date))) {
		console.log('backfill: stopped, WeatherAPI refuses more requests for now');
		break;
	}
}
for (const date of dates) {
	const { size } = pointsWithCompleteHistory(db, date);
	console.log(`backfill: ${date}: ${size} of ${points.length} points complete`);
	if (size < points.length) process.exitCode = 1;
}
