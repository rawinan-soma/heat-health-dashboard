import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { FAKE_TMD_TOKEN, startFakeTmd, type FakeTmd } from './fake-tmd.ts';

const recordedAt = new Date('2026-12-16T15:31:43Z');
const place = 'lat=13.56888&lon=100.65173&fields=tc,rh';
let fake: FakeTmd | undefined;
afterEach(() => fake?.close());

const recorded = (name: string) =>
	JSON.parse(readFileSync(`docs/research/tmd-samples/${name}.json`, 'utf8'));

/** The recorded answers name the nearest grid point; the fake names the requested place. */
const withoutLocation = (body: { WeatherForecasts?: { forecasts: unknown }[] }) =>
	body.WeatherForecasts?.map(({ forecasts }) => forecasts) ?? body;

describe('the fake TMD', () => {
	it.each([
		['range', '', 200, FAKE_TMD_TOKEN],
		['hourly-2026-12-16-48h', 'date=2026-12-16&hour=0&duration=48', 200, FAKE_TMD_TOKEN],
		['hourly-2026-12-18-24h', 'date=2026-12-18&hour=0&duration=24', 200, FAKE_TMD_TOKEN],
		['hourly-2026-12-19-48h', 'date=2026-12-19&hour=0&duration=48', 200, FAKE_TMD_TOKEN],
		['hourly-2026-12-19-12h-empty', 'date=2026-12-19&hour=12&duration=1', 200, FAKE_TMD_TOKEN],
		['error-422-after-last-day', 'date=2026-12-20&hour=0&duration=24', 422, FAKE_TMD_TOKEN],
		['error-401', '', 401, 'made-up']
	])('answers as the real TMD did for %s', async (name, query, status, token) => {
		fake = await startFakeTmd({ now: () => recordedAt });
		const path = `/forecast/location/hourly${query && `/at?${place}&${query}`}`;
		const response = await fetch(fake.baseUrl + path, {
			headers: { authorization: `Bearer ${token}` }
		});
		expect(response.status).toBe(status);
		expect(withoutLocation(await response.json())).toEqual(withoutLocation(recorded(name)));
	});

	it.each(['', `/at?${place}&date=2026-12-16&hour=0&duration=48`])(
		'drops the connection after the headers and half the body: hourly%s',
		async (path) => {
			fake = await startFakeTmd({
				now: () => recordedAt,
				respond: (_, nth) =>
					nth === 1 ? { kind: 'drop', after: 'half the body' } : { kind: 'sample' }
			});
			const ask = () =>
				fetch(`${fake!.baseUrl}/forecast/location/hourly${path}`, {
					headers: { authorization: `Bearer ${FAKE_TMD_TOKEN}` }
				});
			const dropped = await ask();
			expect(dropped.status).toBe(200);
			let received = '';
			const read = async () => {
				for await (const chunk of dropped.body!) received += Buffer.from(chunk).toString();
			};
			await expect(read()).rejects.toThrow();

			const whole = await (await ask()).text();
			expect(received).toBe(whole.slice(0, whole.length / 2));
		}
	);

	it('moves the recorded hours by an offset, at one humidity, and leaves out hours not wanted', async () => {
		const wanted = ['2026-12-16T10:00:00+07:00', '2026-12-16T11:00:00+07:00'];
		fake = await startFakeTmd({
			now: () => recordedAt,
			respond: () => ({
				kind: 'sample',
				tempOffsetC: 2,
				humidity: 70,
				hours: (time) => wanted.includes(time)
			})
		});
		const response = await fetch(
			`${fake.baseUrl}/forecast/location/hourly/at?${place}&date=2026-12-16&hour=0&duration=48`,
			{ headers: { authorization: `Bearer ${FAKE_TMD_TOKEN}` } }
		);
		const hours = (body: { WeatherForecasts: { forecasts: { time: string; data: object }[] }[] }) =>
			body.WeatherForecasts[0].forecasts;
		const samples = hours(recorded('hourly-2026-12-16-48h')) as {
			time: string;
			data: { tc: number };
		}[];
		expect(hours(await response.json())).toEqual(
			samples
				.filter(({ time }) => wanted.includes(time))
				.map(({ time, data }) => ({ time, data: { tc: data.tc + 2, rh: 70 } }))
		);
	});

	it('refuses more than 48 hours with HTTP 422', async () => {
		fake = await startFakeTmd({ now: () => recordedAt });
		const response = await fetch(
			`${fake.baseUrl}/forecast/location/hourly/at?${place}&date=2026-12-16&hour=0&duration=49`,
			{ headers: { authorization: `Bearer ${FAKE_TMD_TOKEN}` } }
		);
		expect(response.status).toBe(422);
	});
});
