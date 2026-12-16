/**
 * The fetch job's process for reader-writer.schedules.test.ts: the real runHourlyFetchJob on its own
 * SQLite connection, in a worker thread so that the page's synchronous reads in the test's thread
 * can stop between two statements while this job commits. After each committed transaction the
 * job stops until the test lets it go on, so the test decides where every commit falls.
 */
import { parentPort } from 'node:worker_threads';
import { points } from '../../../reference/index.ts';
import { steppedClock } from '../../clock.ts';
import { openDb } from '../../db/client.ts';
import { runHourlyFetchJob } from '../../fetch/hourly-fetch.ts';
import type { TmdApi } from '../../fetch/tmd.ts';
import { daysFrom, hourOn, MIDDAY, pointTempC } from './data-state.ts';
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
		.prepare('SELECT count(*) FROM hourly_fetch_run WHERE scheduled_slot = ?')
		.pluck();
	const days = daysFrom(job.slot, 3);
	const tmd: TmdApi = {
		async availableRange() {
			const [first, last] = [hourOn(days[0], 0), hourOn(days[2], 23)];
			return { kind: 'range', range: { first: new Date(first), last: new Date(last) } };
		},
		/** The current attempt's plan says whether the Point at `at` gets its hours. */
		async hourly(at, { date, days: count }) {
			const index = points.findIndex((p) => p.lat === at.lat && p.lon === at.lon);
			const plan = job.attempts[(attempts.get(job.slot) as number) - 1];
			const answered = plan === 'all' || (plan === 'half' && index % 2 === 0);
			if (!answered) return { kind: 'failed', message: 'HTTP 500' };
			const hours = days
				.slice(days.indexOf(date), days.indexOf(date) + count)
				.flatMap((day) => MIDDAY.map((hour) => hourOn(day, hour)));
			return {
				kind: 'hours',
				hours: hours.map((time) => ({
					timeEpoch: time / 1000,
					tempC: pointTempC(index),
					humidity: 70
				}))
			};
		}
	};

	handBack(WriterState.ready);
	try {
		await runHourlyFetchJob({
			db,
			tmd,
			clock: steppedClock(new Date(job.startsAt)),
			slot: new Date(job.slot)
		});
		db.$client.close();
		handBack(WriterState.done);
	} catch (error) {
		db.$client.close();
		console.error(error);
		handBack(WriterState.failed);
	}
}

// The job logs each failed Point; the check has no use for those lines.
console.log = () => {};
