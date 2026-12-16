/**
 * The fetch job's process for reader-writer.schedules.test.ts: the real runFetchJob on its own
 * SQLite connection, in a worker thread so that the page's synchronous reads in the test's thread
 * can stop between two statements while this job commits. After each committed transaction the
 * job stops until the test lets it go on, so the test decides where every commit falls.
 */
import { parentPort } from 'node:worker_threads';
import { points } from '../../../reference/index.ts';
import { steppedClock } from '../../clock.ts';
import { openDb } from '../../db/client.ts';
import { runFetchJob } from '../../fetch/run-fetch.ts';
import type { PointAnswer, WeatherApi } from '../../fetch/weatherapi.ts';
import { daysFrom, hourOn, MIDDAY, pointTempC } from './data-state.ts';
import { HOUR } from './units.ts';
import { TURN, STATE, WriterState, type WriterJob } from './writer-protocol.ts';

/** Runs one job per message, so one worker thread serves every path of a test. */
parentPort!.on('message', (job: WriterJob) => runJob(job));

async function runJob(job: WriterJob) {
	const control = new Int32Array(job.control);
	const handBack = (state: WriterState) => {
		Atomics.store(control, STATE, state);
		Atomics.store(control, TURN, 0);
		Atomics.notify(control, TURN);
		if (state === WriterState.committed || state === WriterState.ready) {
			Atomics.wait(control, TURN, 0);
		}
	};

	const db = openDb(job.path);
	const transaction = db.transaction.bind(db) as typeof db.transaction;
	db.transaction = ((fn, config) => {
		const result = transaction(fn, config);
		handBack(WriterState.committed);
		return result;
	}) as typeof db.transaction;

	const attempts = db.$client
		.prepare('SELECT count(*) FROM fetch_run WHERE scheduled_slot = ?')
		.pluck();
	const hours = daysFrom(job.slot, 2).flatMap((date) => MIDDAY.map((hour) => hourOn(date, hour)));
	const forecast = (index: number): PointAnswer => ({
		kind: 'hours',
		hours: hours.map((time) => ({
			timeEpoch: time / 1000,
			tempC: pointTempC(index),
			humidity: 70,
			heatindexC: 0
		}))
	});
	/** Whether the current attempt's plan answers the Point at `at`, and its index. */
	const planned = (at: { lat: number; lon: number }) => {
		const index = points.findIndex((p) => p.lat === at.lat && p.lon === at.lon);
		const attempt = attempts.get(job.slot / 1000) as number;
		const plan = job.attempts[Math.min(attempt, job.attempts.length) - 1];
		return { index, answered: plan === 'all' || (plan === 'half' && index % 2 === 0) };
	};
	const weatherApi: WeatherApi = {
		async forecast(at) {
			const { index, answered } = planned(at);
			return answered ? forecast(index) : { kind: 'failed', message: 'HTTP 500' };
		},
		async history(at, date) {
			const { index, answered } = planned(at);
			return answered ? historyDay(index, date) : { kind: 'failed', message: 'HTTP 500' };
		}
	};

	/** The 24 hours of `date`, a degree cooler than the Point's forecast so the two never agree. */
	const historyDay = (index: number, date: string): PointAnswer => {
		const midnight = Date.parse(`${date}T00:00:00+07:00`);
		return {
			kind: 'hours',
			hours: Array.from({ length: 24 }, (_, hour) => ({
				timeEpoch: (midnight + hour * HOUR) / 1000,
				tempC: pointTempC(index) - 1,
				humidity: 70,
				heatindexC: 0
			}))
		};
	};

	handBack(WriterState.ready);
	try {
		await runFetchJob({
			db,
			weatherApi,
			clock: steppedClock(new Date(job.startsAt)),
			slot: new Date(job.slot),
			forecastDays: 1
		});
		db.$client.close();
		handBack(WriterState.done);
	} catch (error) {
		db.$client.close();
		console.error(error);
		handBack(WriterState.failed);
	}
}

// runFetch logs each failed Point; the check has no use for those lines.
console.log = () => {};
