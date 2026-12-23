/**
 * `pnpm smoke:weatherapi`: asks WeatherAPI for one Point's forecast with the key in WEATHERAPI_KEY and
 * reports whether the day after tomorrow holds every hour from 10:00 to 18:00. It writes no database.
 * The owner runs it against the real API (docs/runbook.md); tests run it against the fake only,
 * through WEATHERAPI_BASE_URL. Its output never holds the key.
 */
import { heatIndexC, roundHeatIndex } from '../../heat-index.ts';
import { points } from '../../reference/index.ts';
import { thaiDateTime } from '../../thai-date.ts';
import { addDays, dateBkk, hourBkk } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { MIDDAY_HOURS } from '../point-day.ts';
import { weatherApiFromEnv, type WeatherApiHour } from './weatherapi.ts';

/** Prints the results and returns why the smoke test failed, or null. */
async function smoke(): Promise<string | null> {
	const clock = clockFromEnv();
	const api = weatherApiFromEnv(clock);
	if (api === null) return 'WEATHERAPI_KEY is not set';
	const point = points[0];
	const date = addDays(dateBkk(clock.now()), 2);
	const answer = await api.day(point, date);
	if (answer.kind !== 'day') return answer.message;
	const { days, hours } = answer;
	console.log(
		`smoke: point ${point.dist_code} (${point.prov_th}): ${days} days, ${hours.length} hours of ${date}`
	);
	if (hours.length === 0) return `WeatherAPI has no hour of ${date}`;
	const hottest = hours.reduce((a, b) => (heatIndex(b) > heatIndex(a) ? b : a));
	const { timeEpoch, tempC, humidity } = hottest;
	console.log(
		`smoke: hottest hour, ${thaiDateTime(new Date(timeEpoch * 1000))}: ${tempC} °C, ${humidity}%, Heat Index ${roundHeatIndex(heatIndex(hottest)).toFixed(1)} °C`
	);
	const held = new Set(hours.map((hour) => hourBkk(new Date(hour.timeEpoch * 1000))));
	const complete = MIDDAY_HOURS.isSubsetOf(held);
	console.log(`smoke: 10:00 to 18:00 is ${complete ? 'complete' : 'not complete'}`);
	return complete ? null : `${date} lacks an hour from 10:00 to 18:00`;
}

const heatIndex = (hour: WeatherApiHour) => heatIndexC(hour.tempC, hour.humidity);

const problem = await smoke();
console.log(problem === null ? 'smoke: ok' : `smoke: FAILED, ${problem}`);
if (problem !== null) process.exitCode = 1;
