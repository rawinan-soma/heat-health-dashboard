import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { addDays, dateBkk } from '../bangkok-time.ts';
import type { Coordinates } from '../fetch/tmd.ts';

/**
 * A local stand-in for WeatherAPI's forecast.json on the free plan, so tests and CI never call the
 * real one or hold its key. Its days are the first three recorded in docs/research/weatherapi-samples,
 * moved so that the first is today in Asia/Bangkok. They are cooler than the fake TMD's.
 */

type SampleHour = { time: string; temp_c: number; humidity: number };
const sample = JSON.parse(
	readFileSync(resolve('docs/research/weatherapi-samples/forecast-phitsanulok-days4.json'), 'utf8')
) as { forecastday: { hour: SampleHour[] }[] };

export type FakeWeatherApiAnswer =
	/**
	 * The recorded hours, warmer by `tempOffsetC`, all at `humidity` when given, and only those whose
	 * time `hours` accepts, written as WeatherAPI writes it: 2026-12-18 13:00.
	 */
	| {
			kind: 'sample';
			tempOffsetC?: number;
			humidity?: number;
			hours?: (time: string) => boolean;
	  }
	/** HTTP 200 with this body, as it is when it is a string. */
	| { kind: 'body'; body: unknown }
	| { kind: 'error'; status: number; code: number; message: string }
	| { kind: 'rate-limited'; retryAfter?: string }
	/** Never answers: the client's timeout must cut it off. */
	| { kind: 'hang' };

export type FakeWeatherApiRequest = {
	receivedAt: Date;
	keyAccepted: boolean;
	at: Coordinates;
	days: number;
};

/** Chooses the answer for a request with an accepted key. `nth` counts those for one place from 1. */
export type RespondWeatherApi = (
	request: FakeWeatherApiRequest,
	nth: number
) => FakeWeatherApiAnswer;

export type FakeWeatherApi = {
	baseUrl: string;
	requests: FakeWeatherApiRequest[];
	close(): Promise<void>;
};

export const FAKE_WEATHERAPI_KEY = 'fake-weatherapi-key';

export async function startFakeWeatherApi(
	options: {
		now?: () => Date;
		respond?: RespondWeatherApi;
		/** 127.0.0.1 by default; the verify skill's containers reach it on the Docker bridge. */
		host?: string;
	} = {}
): Promise<FakeWeatherApi> {
	const {
		now = () => new Date(),
		respond = (): FakeWeatherApiAnswer => ({ kind: 'sample' }),
		host = '127.0.0.1'
	} = options;
	const requests: FakeWeatherApiRequest[] = [];
	const asked = new Map<string, number>();

	const server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://fake');
		const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
			res.writeHead(status, { 'content-type': 'application/json', ...headers });
			res.end(typeof body === 'string' ? body : JSON.stringify(body));
		};
		const sendError = (status: number, code: number, message: string) =>
			send(status, { error: { code, message } });
		if (url.pathname !== '/forecast.json') return send(404, 'Not Found');

		const key = url.searchParams.get('key');
		const place = url.searchParams.get('q') ?? '';
		const [lat, lon] = place.split(',').map(Number);
		const days = Number(url.searchParams.get('days'));
		const keyAccepted = key === FAKE_WEATHERAPI_KEY;
		const request = { receivedAt: now(), keyAccepted, at: { lat, lon }, days };
		requests.push(request);
		if (!key) return sendError(401, 1002, 'API key is invalid or not provided.');
		if (!keyAccepted) return sendError(401, 2006, `API key ${key} is invalid`);

		const nth = (asked.get(place) ?? 0) + 1;
		asked.set(place, nth);
		const answer = respond(request, nth);
		switch (answer.kind) {
			case 'hang':
				return;
			case 'body':
				return send(200, answer.body);
			case 'error':
				return sendError(answer.status, answer.code, answer.message);
			case 'rate-limited':
				return send(
					429,
					{ error: { code: 2012, message: 'Too many requests' } },
					answer.retryAfter === undefined ? {} : { 'retry-after': answer.retryAfter }
				);
		}
		const today = dateBkk(now());
		// The free plan gives three days, whatever is asked for.
		const forecastday = sample.forecastday.slice(0, Math.min(days, 3)).map(({ hour }, i) => {
			const date = addDays(today, i);
			return { date, hour: hoursOf(hour, date, answer) };
		});
		send(200, { location: { ...request.at, tz_id: 'Asia/Bangkok' }, forecast: { forecastday } });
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

/**
 * The 24 hours of `date` as WeatherAPI writes them. The sample was trimmed to 06:00 to 18:00, so every
 * other hour repeats 06:00. `heatindex_c` is far too high: a value taken from it shows at once.
 */
function hoursOf(
	recorded: SampleHour[],
	date: string,
	{
		tempOffsetC = 0,
		humidity,
		hours = () => true
	}: Extract<FakeWeatherApiAnswer, { kind: 'sample' }>
) {
	return Array.from({ length: 24 }, (_, hour) => {
		const clock = `${String(hour).padStart(2, '0')}:00`;
		const source = recorded.find(({ time }) => time.endsWith(clock)) ?? recorded[0];
		return {
			time_epoch: Date.parse(`${date}T${clock}:00+07:00`) / 1000,
			time: `${date} ${clock}`,
			temp_c: source.temp_c + tempOffsetC,
			humidity: humidity ?? source.humidity,
			heatindex_c: 70
		};
	}).filter(({ time }) => hours(time));
}
