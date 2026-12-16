import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { addDays, dateBkk } from '../bangkok-time.ts';
import type { Coordinates } from '../fetch/weatherapi.ts';

/**
 * A local stand-in for WeatherAPI.com's forecast.json and history.json, so tests and CI never call
 * the real API or hold its key.
 *
 * Every forecast is the recorded Phitsanulok response in docs/research, moved to start on today's
 * Asia/Bangkok date. The recording keeps the hours 06:00–18:00 only.
 *
 * Every history answer is the recorded Phitsanulok history of 2026-12-12, moved to the requested
 * `dt`. That recording is trimmed to 06:00–18:00 too (13 hours), but the live check in
 * docs/research/weatherapi-free-plan.md found 24 hours with the same fields in every real history
 * day. So the fake answers 24 hours: the 13 recorded ones, and for 00:00–05:00 and 19:00–23:00 the
 * recorded 06:00 reading, the coolest of the recording, so the Daily Max comes from recorded hours.
 */

const FORECAST_SAMPLE = resolve('docs/research/weatherapi-samples/forecast-phitsanulok-days4.json');
const HISTORY_SAMPLE = resolve(
	'docs/research/weatherapi-samples/history-phitsanulok-2026-12-12.json'
);

type SampleHour = { time: string; temp_c: number; humidity: number; heatindex_c: number };
type SampleDay = { date: string; day: Record<string, number>; hour: SampleHour[] };
type Sample = { location: Record<string, unknown>; forecastday: SampleDay[] };

/** What the fake answers for one request. */
export type FakeAnswer =
	| {
			kind: 'sample';
			tempOffsetC?: number;
			humidity?: number;
			/** True for each recorded hour the answer holds, as `2026-12-13 18:00`; all when not given. */
			hours?: (time: string) => boolean;
	  }
	/**
	 * A history day with only the 13 recorded hours, under the 24 a complete day has. A forecast
	 * request gets the sample, whose days hold those 13 hours anyway.
	 */
	| { kind: 'short' }
	| { kind: 'error'; status: number; code: number; message: string }
	/** HTTP 429, code 2012, with Retry-After in seconds when given. */
	| { kind: 'rate-limited'; retryAfterS?: number }
	| { kind: 'malformed' }
	/** Never answers, as a request that hangs: the client's timeout must cut it off. */
	| { kind: 'hang' };

/** Which endpoint a request asked, and for history, which day. */
export type FakeEndpoint = { name: 'forecast' } | { name: 'history'; date: string };

/**
 * Chooses the answer for a request. `nth` counts the requests to this endpoint for these
 * coordinates, from 1, so a Point can fail on its first requests and answer on a later one. A
 * function that ignores `endpoint` gives a Point the same answer for its forecast and its history.
 */
export type Respond = (at: Coordinates, nth: number, endpoint: FakeEndpoint) => FakeAnswer;

/** HTTP 403, code 2007: the monthly quota is used up. */
export const QUOTA_EXCEEDED: FakeAnswer = {
	kind: 'error',
	status: 403,
	code: 2007,
	message: 'API key has exceeded calls per month quota.'
};

export type FakeRequest = {
	path: string;
	at: Coordinates;
	/** `days` of a forecast request, NaN for history. */
	days: number;
	/** `dt` of a history request, null for a forecast. */
	date: string | null;
	keyAccepted: boolean;
};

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
		/**
		 * The address to listen on, 127.0.0.1 by default. The verify skill's Compose launch listens
		 * on the Docker bridge's gateway, so the fetch container can reach the fake.
		 */
		host?: string;
	} = {}
): Promise<FakeWeatherApi> {
	const {
		now = () => new Date(),
		respond = (): FakeAnswer => ({ kind: 'sample' }),
		host = '127.0.0.1'
	} = options;
	const forecastSample = JSON.parse(readFileSync(FORECAST_SAMPLE, 'utf8')) as Sample;
	const historySample = JSON.parse(readFileSync(HISTORY_SAMPLE, 'utf8')) as Sample;
	const requests: FakeRequest[] = [];
	const asked = new Map<string, number>();

	const server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://fake');
		const [lat, lon] = (url.searchParams.get('q') ?? '').split(',').map(Number);
		const request = {
			path: url.pathname,
			at: { lat, lon },
			days: Number(url.searchParams.get('days') ?? NaN),
			date: url.searchParams.get('dt'),
			keyAccepted: url.searchParams.get('key') === FAKE_WEATHERAPI_KEY
		};
		requests.push(request);
		const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
			res.writeHead(status, { 'content-type': 'application/json', ...headers });
			res.end(typeof body === 'string' ? body : JSON.stringify(body));
		};

		const endpoint: FakeEndpoint | null =
			request.path === '/forecast.json'
				? { name: 'forecast' }
				: request.path === '/history.json' && request.date
					? { name: 'history', date: request.date }
					: null;
		if (!endpoint) {
			return send(400, { error: { code: 1005, message: 'API request url is invalid.' } });
		}
		if (!request.keyAccepted) {
			return send(401, { error: { code: 2006, message: 'API key provided is invalid' } });
		}
		const asking = `${endpoint.name} ${lat},${lon}`;
		const nth = (asked.get(asking) ?? 0) + 1;
		asked.set(asking, nth);
		const answer = respond(request.at, nth, endpoint);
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
		if (answer.kind === 'hang') return;
		if (endpoint.name === 'forecast') {
			return send(200, forecastBody(forecastSample, request, now(), answer));
		}
		send(200, historyBody(historySample, request, endpoint.date, answer));
	});

	await new Promise<void>((done) => server.listen(0, host, done));
	const { port } = server.address() as AddressInfo;
	return {
		baseUrl: `http://${host}:${port}`,
		requests,
		close: () =>
			new Promise((done) => {
				server.close(() => done());
				server.closeAllConnections();
			})
	};
}

type Adjust = Omit<Extract<FakeAnswer, { kind: 'sample' }>, 'kind'>;

const adjustment = (answer: FakeAnswer): Adjust => (answer.kind === 'sample' ? answer : {});

function forecastBody(sample: Sample, request: FakeRequest, now: Date, answer: FakeAnswer) {
	const today = dateBkk(now);
	const days = sample.forecastday
		.slice(0, request.days)
		.map((sampleDay, index) =>
			movedDay(sampleDay, sampleDay.hour, addDays(today, index), adjustment(answer))
		);
	return {
		location: { ...sample.location, lat: request.at.lat, lon: request.at.lon },
		forecast: { forecastday: days }
	};
}

function historyBody(sample: Sample, request: FakeRequest, date: string, answer: FakeAnswer) {
	const [sampleDay] = sample.forecastday;
	const hours = answer.kind === 'short' ? sampleDay.hour : allDay(sampleDay.hour);
	return {
		location: { ...sample.location, lat: request.at.lat, lon: request.at.lon },
		forecast: { forecastday: [movedDay(sampleDay, hours, date, adjustment(answer))] }
	};
}

/** The 24 hours of a day: the recorded ones, and the first recorded hour in every other hour. */
function allDay(recorded: SampleHour[]): SampleHour[] {
	return Array.from({ length: 24 }, (_, hour) => {
		const clock = `${String(hour).padStart(2, '0')}:00`;
		const found = recorded.find((h) => h.time.endsWith(` ${clock}`));
		return found ?? { ...recorded[0], time: `${recorded[0].time.slice(0, 10)} ${clock}` };
	});
}

function movedDay(sampleDay: SampleDay, hours: SampleHour[], date: string, adjust: Adjust) {
	const { hours: held = () => true } = adjust;
	return {
		date,
		day: sampleDay.day,
		hour: hours
			.map((hour) => ({ ...hour, time: `${date} ${hour.time.slice(11)}` }))
			.filter((hour) => held(hour.time))
			.map((hour) => ({
				...hour,
				// WeatherAPI gives `time` in the location's zone, Asia/Bangkok, which is UTC+7.
				time_epoch: Date.parse(`${hour.time.replace(' ', 'T')}:00+07:00`) / 1000,
				temp_c: hour.temp_c + (adjust.tempOffsetC ?? 0),
				humidity: adjust.humidity ?? hour.humidity
			}))
	};
}
