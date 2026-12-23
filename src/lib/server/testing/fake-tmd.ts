import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { addDays, dateBkk } from '../bangkok-time.ts';
import type { Coordinates } from '../fetch/tmd.ts';

/**
 * A local stand-in for TMD's hourly forecast API, so tests and CI never call the real one or hold
 * its token.
 *
 * Every forecast comes from the 72 hours recorded in docs/research/tmd-samples, moved by whole days
 * so that the recorded first day is today in Asia/Bangkok. Like the real API, it answers only the
 * requested hours inside its available range, which may be none, and refuses a day outside the
 * range's first and last day, more than 48 hours or a place outside its area with HTTP 422.
 */

const SAMPLES = resolve('docs/research/tmd-samples');
const sample = (name: string) => JSON.parse(readFileSync(resolve(SAMPLES, `${name}.json`), 'utf8'));

/** Hours as TMD writes them, such as 2026-12-16T08:00:00+07:00. */
export type FakeTmdRange = { min: string; max: string };
type SampleHour = { time: string; data: { tc: number; rh: number } };

/** What the fake answers for one request. */
export type FakeTmdAnswer =
	/**
	 * The recorded hours, warmer by `tempOffsetC`, all at `humidity` when given, and only those whose
	 * time `hours` accepts, written as TMD writes it. An hour whose time `empty` accepts comes with
	 * `"data":[]`, as TMD sent the last hours of its range on 2026-12-21 (#81). `data` gives an hour
	 * other values than the recorded ones, by its time.
	 */
	| {
			kind: 'sample';
			tempOffsetC?: number;
			humidity?: number;
			hours?: (time: string) => boolean;
			empty?: (time: string) => boolean;
			data?: (time: string) => Partial<SampleHour['data']> | undefined;
	  }
	/** HTTP 200 with this body, as it is when it is a string. */
	| { kind: 'body'; body: unknown }
	| { kind: 'error'; status: number; message: string; location?: string }
	/** HTTP 429, with Retry-After when given. The real one was never seen, so its body is a guess. */
	| { kind: 'rate-limited'; retryAfter?: string }
	/** Never answers, as a request that hangs: the client's timeout must cut it off. */
	| { kind: 'hang' }
	/**
	 * Destroys the connection before any answer, or after HTTP 200, its headers and the first half of
	 * the sample's JSON.
	 */
	| { kind: 'drop'; after: 'nothing' | 'half the body' };

export type FakeTmdRequest = {
	receivedAt: Date;
	tokenAccepted: boolean;
} & (
	| { endpoint: 'range' }
	| {
			endpoint: 'hourly';
			at: Coordinates;
			fields: string | null;
			date: string;
			hour: number;
			duration: number;
	  }
);

/**
 * Chooses the answer for a request with an accepted token. `nth` counts the requests to one
 * URL (a place and date, or the range) from 1, so a Point can fail first and answer later.
 */
export type RespondTmd = (request: FakeTmdRequest, nth: number) => FakeTmdAnswer;

export type FakeTmd = {
	baseUrl: string;
	requests: FakeTmdRequest[];
	close(): Promise<void>;
};

export const FAKE_TMD_TOKEN = 'fake-tmd-token';

export async function startFakeTmd(
	options: {
		now?: () => Date;
		/** The recorded range by default, moved with the hours: today 08:00 to 07:00 three days on. */
		range?: FakeTmdRange;
		respond?: RespondTmd;
		/** 127.0.0.1 by default; the verify skill's containers reach it on the Docker bridge. */
		host?: string;
	} = {}
): Promise<FakeTmd> {
	const {
		now = () => new Date(),
		respond = (): FakeTmdAnswer => ({ kind: 'sample' }),
		host = '127.0.0.1'
	} = options;
	const recorded = recordedHours();
	const requests: FakeTmdRequest[] = [];
	const asked = new Map<string, number>();

	const server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://fake');
		const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
			res.writeHead(status, { 'content-type': 'application/json', ...headers });
			res.end(typeof body === 'string' ? body : JSON.stringify(body));
		};
		const request = parseRequest(url, {
			receivedAt: now(),
			tokenAccepted: req.headers.authorization === `Bearer ${FAKE_TMD_TOKEN}`
		});
		if (!request) return send(404, { error: 'Not Found' });
		requests.push(request);
		if (!request.tokenAccepted) return send(401, sample('error-401'));

		const nth = (asked.get(url.href) ?? 0) + 1;
		asked.set(url.href, nth);
		const answer = respond(request, nth);
		switch (answer.kind) {
			case 'hang':
				return;
			case 'drop':
				if (answer.after === 'nothing') return req.destroy();
				break;
			case 'body':
				return send(200, answer.body);
			case 'error':
				return send(
					answer.status,
					{ error: answer.message },
					answer.location === undefined ? {} : { location: answer.location }
				);
			case 'rate-limited': {
				const { retryAfter } = answer;
				return send(
					429,
					{ error: 'Too Many Attempts.' },
					retryAfter === undefined ? {} : { 'retry-after': retryAfter }
				);
			}
		}

		const sendSample = (body: unknown) => {
			if (answer.kind !== 'drop') return send(200, body);
			const json = JSON.stringify(body);
			res.writeHead(200, { 'content-type': 'application/json' });
			res.write(json.slice(0, json.length / 2), () => res.destroy());
		};

		const today = dateBkk(now());
		const { min, max } = options.range ?? {
			min: `${today}T08:00:00+07:00`,
			max: `${addDays(today, 3)}T07:00:00+07:00`
		};
		if (request.endpoint === 'range') return sendSample({ hourly_data: { min, max } });

		const refused = refusal(request, { min, max });
		if (refused) return send(422, refused);
		const { date, hour, duration, at } = request;
		const forecasts = Array.from({ length: duration }, (_, i) => wireTime(date, hour + i))
			.filter((time) => Date.parse(time) >= Date.parse(min) && Date.parse(time) <= Date.parse(max))
			.filter((time) => answer.kind !== 'sample' || (answer.hours?.(time) ?? true))
			.map((time) => {
				const since = (Date.parse(time) - Date.parse(`${today}T08:00:00+07:00`)) / 3_600_000;
				const { tc, rh } = recorded[((since % 72) + 72) % 72].data;
				const {
					tempOffsetC = 0,
					humidity = rh,
					empty,
					data
				} = answer.kind === 'sample' ? answer : {};
				if (empty?.(time)) return { time, data: [] };
				return { time, data: { rh: humidity, tc: tc + tempOffsetC, ...data?.(time) } };
			});
		sendSample({ WeatherForecasts: [{ location: at, forecasts }] });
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

/** The 72 recorded hours in order, from 2026-12-16 08:00 to 2026-12-19 07:00. */
function recordedHours(): SampleHour[] {
	return ['hourly-2026-12-16-48h', 'hourly-2026-12-18-24h', 'hourly-2026-12-19-48h'].flatMap(
		(name) => sample(name).WeatherForecasts[0].forecasts
	);
}

function parseRequest(
	url: URL,
	seen: Pick<FakeTmdRequest, 'receivedAt' | 'tokenAccepted'>
): FakeTmdRequest | null {
	if (url.pathname === '/forecast/location/hourly') return { ...seen, endpoint: 'range' };
	if (url.pathname !== '/forecast/location/hourly/at') return null;
	const number = (name: string) => Number(url.searchParams.get(name) ?? NaN);
	return {
		...seen,
		endpoint: 'hourly',
		at: { lat: number('lat'), lon: number('lon') },
		fields: url.searchParams.get('fields'),
		date: url.searchParams.get('date') ?? '',
		hour: number('hour'),
		duration: number('duration')
	};
}

/**
 * Why TMD would refuse the request, in TMD's shape, or null. Only the wording for a day after the
 * range was recorded; the area is a rough box around Thailand. TMD gives a missing date, hour or
 * duration a default, but a client that leaves one out gets hours it did not choose, so the fake
 * refuses that too.
 */
function refusal(
	{ at, date, hour, duration }: Extract<FakeTmdRequest, { endpoint: 'hourly' }>,
	{ min, max }: FakeTmdRange
): Record<string, string[]> | null {
	const [first, last] = [dateBkk(new Date(min)), dateBkk(new Date(max))];
	if (date === '' || Number.isNaN(hour)) return { date: ['The date and hour are required.'] };
	if (date < first) return { date: [`The date must be a date after or equal to ${first}.`] };
	if (date > last) return { date: [`The date must be a date before or equal to ${last}.`] };
	if (!(duration >= 1 && duration <= 48)) return { duration: ['The duration must be 1 to 48.'] };
	if (!(at.lat > 5 && at.lat < 21 && at.lon > 97 && at.lon < 106)) {
		return { lat: ['The location is outside the area.'] };
	}
	return null;
}

/** The hour `hour` hours after 00:00 of `date`, as TMD writes it. */
function wireTime(date: string, hour: number): string {
	const clock = String(hour % 24).padStart(2, '0');
	return `${addDays(date, Math.floor(hour / 24))}T${clock}:00:00+07:00`;
}
