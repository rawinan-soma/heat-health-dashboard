/**
 * `pnpm smoke:fetch`: asks WeatherAPI for one Point's forecast and yesterday's history with the key
 * in WEATHERAPI_KEY, and reports what came back. It writes no database. The owner runs it against
 * the real API before a release (docs/runbook.md); tests run it against the fake only, through
 * WEATHERAPI_BASE_URL. Its output never holds the key or a request URL.
 */
import { points } from '../../reference/index.ts';
import { addDays, dateBkk } from '../bangkok-time.ts';
import { clockFromEnv } from '../clock.ts';
import { forecastDaysFromEnv } from '../forecast-days.ts';
import { createWeatherApi, WEATHERAPI_COM, type PointAnswer } from './weatherapi.ts';

const key = process.env.WEATHERAPI_KEY;
if (!key) throw new Error('WEATHERAPI_KEY is not set');

const point = points[0];
const api = createWeatherApi({ key, baseUrl: process.env.WEATHERAPI_BASE_URL || WEATHERAPI_COM });
const days = 1 + forecastDaysFromEnv();
const yesterday = addDays(dateBkk(clockFromEnv().now()), -1);

const report = (what: string, answer: PointAnswer): boolean => {
	const ok = answer.kind === 'hours' && answer.hours.length > 0;
	const detail = answer.kind === 'hours' ? `${answer.hours.length} hours` : answer.message;
	console.log(`smoke: point ${point.dist_code} (${point.prov_th}), ${what}: ${detail}`);
	return ok;
};

const forecastOk = report(`forecast of ${days} days`, await api.forecast(point, days));
const historyOk = report(`history of ${yesterday}`, await api.history(point, yesterday));
const ok = forecastOk && historyOk;
console.log(ok ? 'smoke: ok' : 'smoke: FAILED');
if (!ok) process.exitCode = 1;
