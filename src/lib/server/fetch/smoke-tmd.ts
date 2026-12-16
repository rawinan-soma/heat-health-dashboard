/**
 * `pnpm smoke:tmd`: asks TMD for its available range and one Point's hourly forecast with the token
 * in TMD_NWP_TOKEN, and reports what came back. It writes no database. The owner runs it against the
 * real API (docs/runbook.md); tests run it against the fake only, through TMD_BASE_URL. Its output
 * never holds the token.
 */
import { heatIndexC, roundHeatIndex } from '../../heat-index.ts';
import { points } from '../../reference/index.ts';
import { thaiDateTime } from '../../thai-date.ts';
import { dateBkk } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { planRequests, tmdApiFromEnv, type TmdHour } from './tmd.ts';

const clock = clockFromEnv();
const api = tmdApiFromEnv(clock);
const point = points[0];

/** Prints the results and returns why the smoke test failed, or null. */
async function smoke(): Promise<string | null> {
	const available = await api.availableRange();
	if (available.kind !== 'range') return `available range: ${available.message}`;
	const { first, last } = available.range;
	console.log(`smoke: TMD has ${thaiDateTime(first)} to ${thaiDateTime(last)}`);

	const requests = planRequests(available.range, clock.now());
	if (requests.length === 0) return 'TMD has nothing for today or the next two days';

	const hours: TmdHour[] = [];
	for (const request of requests) {
		const answer = await api.hourly(point, request);
		const asked = `${24 * request.days} hours from ${request.date}`;
		if (answer.kind !== 'hours') return `${asked}: ${answer.message}`;
		console.log(
			`smoke: point ${point.dist_code} (${point.prov_th}), ${asked}: ${answer.hours.length} hours`
		);
		hours.push(...answer.hours);
	}
	if (hours.length === 0) return 'TMD sent no hours';

	const byDay = Map.groupBy(hours, (hour) => dateBkk(new Date(hour.timeEpoch * 1000)));
	for (const day of byDay.values()) {
		const hottest = day.reduce((a, b) => (heatIndex(b) > heatIndex(a) ? b : a));
		const { timeEpoch, tempC, humidity } = hottest;
		console.log(
			`smoke: hottest of ${day.length} hours, ${thaiDateTime(new Date(timeEpoch * 1000))}: ${tempC} °C, ${humidity}%, Heat Index ${roundHeatIndex(heatIndex(hottest)).toFixed(1)} °C`
		);
	}
	return null;
}

const heatIndex = (hour: TmdHour) => heatIndexC(hour.tempC, hour.humidity);

const problem = await smoke();
console.log(problem === null ? 'smoke: ok' : `smoke: FAILED, ${problem}`);
if (problem !== null) process.exitCode = 1;
