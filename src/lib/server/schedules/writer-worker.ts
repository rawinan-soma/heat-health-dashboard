/**
 * The fetch job's process for reader-writer.schedules.test.ts: the real runFetchJob on its own
 * SQLite connection, in a worker thread so that the page's synchronous reads in the test's thread
 * can stop between two statements while this job commits. After each committed transaction the
 * job stops until the test lets it go on, so the test decides where every commit falls.
 */
import { parentPort } from 'node:worker_threads';
import { points } from '../../reference/index.ts';
import { steppedClock } from '../clock.ts';
import { openDb } from '../db/client.ts';
import { runFetchJob } from '../fetch/run-fetch.ts';
import type { PointAnswer, WeatherApi } from '../fetch/weatherapi.ts';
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
	const day = Date.parse(
		`${new Date(job.slot + 7 * 3600_000).toISOString().slice(0, 10)}T12:00:00+07:00`
	);
	const forecast = (index: number): PointAnswer => ({
		kind: 'forecast',
		hours: [0, 1].map((d) => ({
			timeEpoch: (day + d * 86_400_000) / 1000,
			tempC: 30 + (index % 11),
			humidity: 70,
			heatindexC: 0
		}))
	});
	const weatherApi: WeatherApi = {
		async forecast(at) {
			const index = points.findIndex((p) => p.lat === at.lat && p.lon === at.lon);
			const attempt = attempts.get(job.slot / 1000) as number;
			const plan = job.attempts[Math.min(attempt, job.attempts.length) - 1];
			const answered = plan === 'all' || (plan === 'half' && index % 2 === 0);
			return answered ? forecast(index) : { kind: 'failed', message: 'HTTP 500' };
		}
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
