import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { dateBkk } from '../bangkok-time.ts';
import type { Coordinates } from '../fetch/weatherapi.ts';

/**
 * A local stand-in for WeatherAPI.com's forecast.json, so tests and CI never call the real API or
 * hold its key. Every forecast is the recorded Phitsanulok response in docs/research, moved to
 * start on today's Asia/Bangkok date. The recording keeps the hours 06:00–18:00 only.
 */

const SAMPLE = resolve('docs/research/weatherapi-samples/forecast-phitsanulok-days4.json');

type SampleHour = { time: string; temp_c: number; humidity: number; heatindex_c: number };
type SampleDay = { date: string; day: Record<string, number>; hour: SampleHour[] };
type Sample = { location: Record<string, unknown>; forecastday: SampleDay[] };

/** What the fake answers for one Point. */
export type FakeForecast =
	| { kind: 'sample'; tempOffsetC?: number; humidity?: number }
	| { kind: 'error'; status: number; code: number; message: string }
	/** HTTP 429, code 2012, with Retry-After in seconds when given. */
	| { kind: 'rate-limited'; retryAfterS?: number }
	| { kind: 'malformed' };

/**
 * Chooses the answer for a Point. `nth` counts the requests for these coordinates to this fake,
 * from 1, so a Point can fail on its first requests and answer on a later one.
 */
export type Respond = (at: Coordinates, nth: number) => FakeForecast;

/** HTTP 403, code 2007: the monthly quota is used up. */
export const QUOTA_EXCEEDED: FakeForecast = {
	kind: 'error',
	status: 403,
	code: 2007,
	message: 'API key has exceeded calls per month quota.'
};

export type FakeRequest = { path: string; at: Coordinates; days: number; keyAccepted: boolean };

export type FakeWeatherApi = {
	baseUrl: string;
	requests: FakeRequest[];
	close(): Promise<void>;
};

export const FAKE_WEATHERAPI_KEY = 'fake-weatherapi-key';

export async function startFakeWeatherApi(
	options: {
		now?: () => Date;
		respond?: Respond;
	} = {}
): Promise<FakeWeatherApi> {
	const { now = () => new Date(), respond = (): FakeForecast => ({ kind: 'sample' }) } = options;
	const sample = JSON.parse(readFileSync(SAMPLE, 'utf8')) as Sample;
	const requests: FakeRequest[] = [];
	const asked = new Map<string, number>();

	const server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://fake');
		const [lat, lon] = (url.searchParams.get('q') ?? '').split(',').map(Number);
		const request = {
			path: url.pathname,
			at: { lat, lon },
			days: Number(url.searchParams.get('days')),
			keyAccepted: url.searchParams.get('key') === FAKE_WEATHERAPI_KEY
		};
		requests.push(request);
		const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
			res.writeHead(status, { 'content-type': 'application/json', ...headers });
			res.end(typeof body === 'string' ? body : JSON.stringify(body));
		};

		if (request.path !== '/forecast.json') {
			return send(400, { error: { code: 1005, message: 'API request url is invalid.' } });
		}
		if (!request.keyAccepted) {
			return send(401, { error: { code: 2006, message: 'API key provided is invalid' } });
		}
		const coordinates = `${lat},${lon}`;
		const nth = (asked.get(coordinates) ?? 0) + 1;
		asked.set(coordinates, nth);
		const answer = respond(request.at, nth);
		if (answer.kind === 'error') {
			return send(answer.status, { error: { code: answer.code, message: answer.message } });
		}
		if (answer.kind === 'rate-limited') {
			return send(
				429,
				{ error: { code: 2012, message: 'API calls per second exceeded.' } },
				answer.retryAfterS === undefined ? {} : { 'retry-after': String(answer.retryAfterS) }
			);
		}
		if (answer.kind === 'malformed') return send(200, '{"forecast":');
		send(200, forecastBody(sample, request, now(), answer));
	});

	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const { port } = server.address() as AddressInfo;
	return {
		baseUrl: `http://127.0.0.1:${port}`,
		requests,
		close: () => new Promise((done) => server.close(() => done()))
	};
}

function forecastBody(
	sample: Sample,
	request: FakeRequest,
	now: Date,
	answer: { tempOffsetC?: number; humidity?: number }
) {
	const today = Date.parse(`${dateBkk(now)}T00:00:00Z`);
	const days = sample.forecastday.slice(0, request.days).map((sampleDay, index) => {
		const date = new Date(today + index * 86_400_000).toISOString().slice(0, 10);
		return {
			date,
			day: sampleDay.day,
			hour: sampleDay.hour.map((hour) => {
				const time = `${date} ${hour.time.slice(11)}`;
				return {
					...hour,
					time,
					// WeatherAPI gives `time` in the location's zone, Asia/Bangkok, which is UTC+7.
					time_epoch: Date.parse(`${time.replace(' ', 'T')}:00+07:00`) / 1000,
					temp_c: hour.temp_c + (answer.tempOffsetC ?? 0),
					humidity: answer.humidity ?? hour.humidity
				};
			})
		};
	});
	return {
		location: { ...sample.location, lat: request.at.lat, lon: request.at.lon },
		forecast: { forecastday: days }
	};
}
