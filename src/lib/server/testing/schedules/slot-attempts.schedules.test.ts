import { describe, expect, it, vi } from 'vitest';
import { points } from '../../../reference/index.ts';
import { openDb } from '../../db/client.ts';
import { nextPointStep } from '../../fetch/policy.ts';
import type { PointAnswer } from '../../fetch/weatherapi.ts';
import { explore, describePath, type Choose } from './explore.ts';
import { DAY, HOUR, MINUTE, SECOND } from './units.ts';
import { writeSets, type SetSeed } from './data-state.ts';
import {
	setCounts,
	simulateSlot,
	sinceSlot,
	type AnswerOption,
	type JobSpec,
	type SetCount,
	type SimResult
} from './slot-sim.ts';

// Two Points keep every path short. The job treats the list as data, so its decisions do not
// depend on how long the list is.
vi.mock('../../../reference/index.ts', async (importOriginal) => {
	const real = await importOriginal<typeof import('../../../reference/index.ts')>();
	return { ...real, points: real.points.slice(0, 2) };
});

// 06:00 Asia/Bangkok on 2026-04-14, which is 23:00 UTC the day before.
const slot = new Date('2026-04-13T23:00:00Z');
const at = (ms: number) => slot.getTime() + ms;

const hours = (): PointAnswer => ({
	kind: 'hours',
	hours: [1, 2].map((h) => ({
		timeEpoch: (slot.getTime() + h * HOUR) / 1000,
		tempC: 38,
		humidity: 60,
		heatindexC: 50
	}))
});
const FORECAST: AnswerOption = { label: 'a forecast', answer: hours };
const FAILED: AnswerOption = {
	label: 'HTTP 500',
	answer: () => ({ kind: 'failed', message: 'HTTP 500' })
};
const QUOTA: AnswerOption = {
	label: '403 code 2007',
	answer: () => ({ kind: 'quota-exceeded', message: 'HTTP 403 code 2007' })
};
const rateLimited = (retryAfterMs: number | null): AnswerOption => ({
	label: `429 Retry-After ${retryAfterMs === null ? 'missing' : `${retryAfterMs / SECOND} s`}`,
	answer: () => ({ kind: 'rate-limited', retryAfterMs, message: 'HTTP 429 code 2012' })
});

type Sim = SimResult & { jobs: JobSpec[]; seeded: SetCount[] };

/**
 * Sets of earlier slots in the database when the job starts. The one from 36 h before has expired
 * already; the one from 24 h before expires at slot + 7 s, during the slot's attempts; the one from
 * 12 h before stays valid through the slot's hour.
 */
const earlierSets: SetSeed[] = [36, 24, 12].map((hoursBefore) => ({
	slot: slot.getTime() - hoursBefore * HOUR,
	fetchedAt: () => slot.getTime() - hoursBefore * HOUR + 7 * SECOND,
	humidity: 50
}));

async function run(
	choose: Choose,
	jobs: JobSpec[],
	answers: (attempt: number) => AnswerOption[]
): Promise<Sim> {
	const db = openDb(':memory:');
	writeSets(db, earlierSets);
	const seeded = setCounts(db);
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	try {
		const sim = await simulateSlot({ db, slot, points, jobs, answers, choose });
		return { ...sim, jobs, seeded };
	} finally {
		log.mockRestore();
		db.$client.close();
	}
}

/** What holds for every slot, however many jobs run it. */
function checkSlot(sim: Sim) {
	const { attempts } = sim;
	assert(attempts.length <= 4, `the slot has ${attempts.length} attempts, more than 4`);
	attempts.forEach((row, i) =>
		assert(row.attempt === i + 1, `attempt ${i + 1} is recorded as attempt ${row.attempt}`)
	);
	for (const row of attempts) {
		const since = row.startedAt - slot.getTime();
		assert(
			since >= 0 && since < HOUR,
			`attempt ${row.attempt} starts ${since / MINUTE} min after the slot, outside its hour`
		);
		assert(row.status !== null, `attempt ${row.attempt} never recorded its result`);
	}
	assert(
		sameList(sim.setPoints, [...sim.answeredPoints].sort()),
		`the set holds ${sim.setPoints} but WeatherAPI gave forecasts for ${[...sim.answeredPoints]}`
	);
	for (const job of sim.jobs) checkJob(sim, job.name);
	checkExpiryDelete(sim);
}

/** Each attempt deletes every set expired when it finishes, and leaves every other set whole. */
function checkExpiryDelete(sim: Sim) {
	for (const { finishedAt, sets } of sim.setsAfter) {
		const when = sinceSlot(finishedAt - slot.getTime());
		for (const set of sets) {
			assert(
				set.oldest + DAY >= finishedAt,
				`the attempt that finished at ${when} left the set of ${new Date(set.slot).toISOString()}, expired since ${sinceSlot(set.oldest + DAY - slot.getTime())}`
			);
		}
		for (const set of sim.seeded) {
			if (set.oldest + DAY < finishedAt) continue;
			const kept = sets.find((s) => s.slot === set.slot);
			assert(
				kept?.rows === set.rows,
				`the attempt that finished at ${when} deleted rows of the set of ${new Date(set.slot).toISOString()}, which had not expired`
			);
		}
	}
}

/** What holds for each job on its own: retries, pacing, 429 and 403 handling, statuses. */
function checkJob(sim: Sim, job: string) {
	const results = sim.results.get(job) ?? [];
	const requests = sim.requests.filter((r) => r.job === job);
	for (let i = 1; i < requests.length; i++) {
		const gap = requests[i].at - requests[i - 1].at;
		assert(gap >= 100, `${job} sends two requests ${gap} ms apart, faster than 10 a second`);
	}
	results.forEach((result, i) => {
		const row = sim.attempts.find((a) => a.attempt === result.attempt)!;
		const asked = requests.filter((r) => r.attempt === i + 1);
		if (i > 0) {
			const previous = results[i - 1];
			const earliest = Math.floor((previous.finishedAt.getTime() + 15 * MINUTE) / SECOND) * SECOND;
			assert(
				row.startedAt >= earliest,
				`${job} starts attempt ${result.attempt} less than 15 min after its previous attempt`
			);
			assert(
				previous.status !== 'ok' && previous.stoppedBy !== 'quota',
				`${job} attempts again after an attempt that was ${previous.status}, stopped by ${previous.stoppedBy}`
			);
		}
		const quota = asked.findIndex((r) => r.answer === QUOTA.label);
		assert(
			(quota !== -1) === (result.stoppedBy === 'quota'),
			`${job} attempt ${result.attempt}: stopped by ${result.stoppedBy} after ${quota === -1 ? 'no' : 'a'} 403 code 2007`
		);
		if (quota !== -1) {
			assert(quota === asked.length - 1, `${job} keeps asking after 403 code 2007`);
		}
		let waits = 0;
		asked.forEach((request, k) => {
			if (!request.answer.startsWith('429')) return;
			const next = asked[k + 1];
			const retryAfter = request.answer.includes('missing')
				? SECOND
				: Number(request.answer.match(/Retry-After (\d+) s/)![1]) * SECOND;
			if (next?.pointId === request.pointId) {
				waits++;
				assert(retryAfter <= MINUTE, `${job} waits ${retryAfter} ms on a 429, over a minute`);
				assert(
					next.at - request.at >= retryAfter,
					`${job} asks again ${next.at - request.at} ms after a 429 that said ${retryAfter} ms`
				);
			} else {
				assert(
					next === undefined,
					`${job} moves on to the next Point after a 429 it did not wait on`
				);
				assert(
					result.stoppedBy === 'rate-limit',
					`${job} gave up on a 429 without a rate-limit stop`
				);
			}
		});
		assert(waits <= 5, `${job} attempt ${result.attempt} waits on 429 ${waits} times, more than 5`);
		const expected =
			result.stoppedBy === 'quota' || result.forecastPoints === 0
				? 'failed'
				: result.forecastPoints === points.length
					? 'ok'
					: 'partial';
		assert(
			result.status === expected && row.status === expected,
			`${job} attempt ${result.attempt} with ${result.forecastPoints} of ${points.length} Points is ${row.status}, not ${expected}`
		);
	});
}

/** A job alone also stops only for a reason, and asks only for Points the set lacks. */
function checkLoneJob(sim: Sim) {
	const [job] = sim.jobs;
	const results = sim.results.get(job.name)!;
	const last = results.at(-1);
	if (!last) {
		const since = job.startsAt - slot.getTime();
		assert(since < 0 || since >= HOUR, `${job.name} started inside the hour and made no attempt`);
		return;
	}
	const stopped =
		last.status === 'ok' ||
		last.stoppedBy === 'quota' ||
		last.attempt === 4 ||
		last.finishedAt.getTime() + 15 * MINUTE >= slot.getTime() + HOUR;
	assert(
		stopped,
		`${job.name} stops after attempt ${last.attempt} (${last.status}) with a retry left`
	);
	const answered = new Set<string>();
	for (const request of sim.requests.filter((r) => r.endpoint === 'forecast')) {
		assert(
			!answered.has(request.pointId),
			`attempt ${request.attempt} asks again for ${request.pointId}, already in the set`
		);
		if (request.answer === FORECAST.label) answered.add(request.pointId);
	}
	const reached = new Set(
		sim.requests.filter((r) => r.endpoint === 'forecast').map((r) => r.pointId)
	);
	if (last.stoppedBy === null && last.status !== 'ok') {
		assert(reached.size === points.length, `an attempt that did not stop skipped a Point`);
	}
}

function assert(ok: boolean, message: string): asserts ok {
	if (!ok) throw new Error(message);
}

const sameList = (a: string[], b: string[]) => a.join() === b.join();

const startOffsets = [0, 30 * MINUTE, HOUR - SECOND, HOUR, 2 * HOUR, -MINUTE];

describe('the attempts of a Scheduled Slot', () => {
	it('keep every rule for one job, whatever each request answers', async () => {
		const { runs } = await explore(async (choose) => {
			const offset =
				startOffsets[
					choose(startOffsets.map((ms) => `the job starts at slot + ${ms / MINUTE} min`))
				];
			const sim = await run(choose, [{ name: 'job', startsAt: at(offset) }], () => [
				FORECAST,
				FAILED
			]);
			checkSlot(sim);
			checkLoneJob(sim);
		});
		console.info(`one job, forecast or HTTP 500: ${runs} paths`);
		expect(runs).toBeGreaterThan(30);
	});

	it('handle 429 and 403 for one job', async () => {
		// Every answer kind in the first attempt; the retries then end the slot in every way.
		const first = [FORECAST, FAILED, QUOTA, rateLimited(null), rateLimited(61 * SECOND)];
		const retries = [FORECAST, FAILED, QUOTA];
		const { runs } = await explore(async (choose) => {
			const sim = await run(choose, [{ name: 'job', startsAt: at(0) }], (attempt) =>
				attempt === 1 ? first : retries
			);
			checkSlot(sim);
			checkLoneJob(sim);
		});
		console.info(`one job, every answer kind: ${runs} paths`);
		expect(runs).toBeGreaterThan(1000);
	}, 120_000);
});

const manualOffsets = [5 * MINUTE, 16 * MINUTE, 31 * MINUTE, 46 * MINUTE];

describe('two jobs on one Scheduled Slot', () => {
	// The timer's job is done by slot + 45 min at the latest, so a job at slot + 59 min runs after
	// it: a restart or a late manual run. It finds the attempts already made and keeps the cap.
	it('keep every rule when a second job starts after the first ended', async () => {
		const { runs } = await explore(async (choose) => {
			const sim = await run(
				choose,
				[
					{ name: 'timer job', startsAt: at(0) },
					{ name: 'manual job', startsAt: at(59 * MINUTE) }
				],
				() => [FORECAST, FAILED]
			);
			checkSlot(sim);
		});
		console.info(`a second job after the first: ${runs} paths`);
		expect(runs).toBeGreaterThan(20);
	});

	// Known finding, not fixed here: the timer's job and a manual `docker compose run --rm fetch`
	// for the same slot each check the cap against the attempt count they read, and startRun
	// numbers the attempt from the count it reads later. The slot then gets a fifth attempt.
	// When the code is fixed this test fails: make it assert the rules hold, like the tests above.
	it('can make a fifth attempt (known finding)', async () => {
		const messages = new Set<string>();
		const twoJobs = (check: (sim: Sim) => void) =>
			explore(
				async (choose) => {
					const offset =
						manualOffsets[
							choose(manualOffsets.map((ms) => `a manual job starts at slot + ${ms / MINUTE} min`))
						];
					const sim = await run(
						choose,
						[
							{ name: 'timer job', startsAt: at(0) },
							{ name: 'manual job', startsAt: at(offset) }
						],
						() => [FORECAST, FAILED]
					);
					check(sim);
				},
				{ collect: true }
			);
		const result = await twoJobs((sim) => {
			try {
				checkSlot(sim);
			} catch (error) {
				messages.add((error as Error).message.replace(/\d+ attempts/, 'N attempts'));
				throw error;
			}
		});
		const asking = await twoJobs((sim) => {
			const late = sim.requests.find((r) => sim.results.get(r.job)![r.attempt - 1].attempt > 4);
			if (late) throw new Error(`${late.job} asks WeatherAPI in the slot's attempt 5`);
		});
		const fixed = 'the finding is fixed: turn this test into one that the rules hold';
		expect(result.failures, fixed).toBeGreaterThan(0);
		expect(asking.failures, fixed).toBeGreaterThan(0);
		console.info(
			`two jobs: ${result.runs} paths, ${result.failures} break a rule; shortest:\n${describePath(result.shortest!.path, result.shortest!.error)}`
		);
		console.info(
			`shortest with requests:\n${describePath(asking.shortest!.path, asking.shortest!.error)}`
		);
		expect([...messages]).toEqual(['the slot has N attempts, more than 4']);
	}, 120_000);
});

describe('the step after a 429', () => {
	// Every Retry-After around the bounds, with every wait count up to past the cap, against the
	// rule: wait as Retry-After says (1 s when it is missing) unless the attempt already waited 5
	// times or the wait is over a minute, and then stop the attempt.
	it('waits or stops by the rule at every bound', () => {
		const retryAfters = [null, 0, 1, 999, 1000, 59_999, 60_000, 60_001, HOUR];
		let checked = 0;
		for (const retryAfterMs of retryAfters) {
			for (let waits = 0; waits <= 7; waits++) {
				const ms = retryAfterMs ?? SECOND;
				const expected =
					waits >= 5 || ms > MINUTE
						? { kind: 'stop-attempt', stop: 'rate-limit' }
						: { kind: 'wait-and-ask-again', ms };
				const answer = { kind: 'rate-limited', retryAfterMs, message: '' } as const;
				expect(nextPointStep(answer, waits), `Retry-After ${retryAfterMs}, ${waits} waits`).toEqual(
					expected
				);
				checked++;
			}
		}
		expect(checked).toBe(retryAfters.length * 8);
	});
});
