import { describe, expect, it, vi } from 'vitest';
import { points } from '../../../reference/index.ts';
import { openDb } from '../../db/client.ts';
import { REQUEST_TIMEOUT_MS, stepAfterProblem } from '../../fetch/hourly-policy.ts';
import { explore, type Choose } from './explore.ts';
import {
	clockTime,
	midnight,
	minutes,
	simulateHourly,
	type Answer,
	type JobSpec,
	type Request,
	type Run,
	type Sim
} from './hourly-sim.ts';
import { HOUR, MINUTE, SECOND } from './units.ts';

// Two Points keep every path short. The job treats the list as data, so its decisions do not
// depend on how long the list is.
vi.mock('../../../reference/index.ts', async (importOriginal) => {
	const real = await importOriginal<typeof import('../../../reference/index.ts')>();
	return { ...real, points: real.points.slice(0, 2) };
});

/** 10:00 Asia/Bangkok on 2026-12-16. */
const slot = Date.parse('2026-12-16T03:00:00Z');
const ids = points.map((p) => p.dist_code);

const OK: Answer = { label: 'ok', kind: 'ok' };
const FAILED: Answer = { label: 'HTTP 500', kind: 'status', status: 500 };
const REFUSED: Answer = { label: 'HTTP 401', kind: 'status', status: 401 };
const HANGS: Answer = { label: 'a hang', kind: 'hang' };
const KILLED: Answer = { label: 'the job is killed', kind: 'killed' };
const limited = (retryAfter?: string, takesMs = 0): Answer => ({
	label: `HTTP 429 with Retry-After ${retryAfter ?? 'missing'}`,
	kind: 'status',
	status: 429,
	retryAfter,
	takesMs
});

type Scenario = Omit<Parameters<typeof simulateHourly>[0], 'db' | 'choose'>;

// One database, emptied for each path: opening and migrating one takes longer than most paths.
const db = openDb(':memory:');
/** How long a job may wait for the write lock before it stores its result. */
const lockWait = db.$client.pragma('busy_timeout', { simple: true }) as number;
const empty = ['point_hour', 'point_fetch', 'hourly_fetch_run', 'sqlite_sequence'].map((table) =>
	db.$client.prepare(`DELETE FROM ${table}`)
);

async function run(choose: Choose, scenario: Scenario): Promise<Sim> {
	for (const statement of empty) statement.run();
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	try {
		const sim = await simulateHourly({ ...scenario, db, choose });
		checkRules(sim, scenario);
		return sim;
	} finally {
		log.mockRestore();
	}
}

const ms = (instant: Date) => instant.getTime();
const is = (status: number) => (request: Request) =>
	request.answer.kind === 'status' && request.answer.status === status;

/** The requests an attempt made: its job's, from its start to the job's next attempt. */
function requestsOf(sim: Sim, run: Run): Request[] {
	const next = sim.runs.find((other) => other.job === run.job && other.id > run.id);
	return sim.requests.filter(
		(r) =>
			r.job === run.job && r.sentAt >= ms(run.startedAt) && (!next || r.sentAt < ms(next.startedAt))
	);
}

/** The Points whose every request got hours, with those hours and when the last one came. */
function wholePoints(requests: Request[]) {
	const whole = new Map<string, { temps: Map<number, number>; at: number }>();
	for (const id of ids) {
		const asked = requests.filter((r) => r.asks?.pointId === id && !is(429)(r));
		const days = asked.reduce((sum, r) => sum + r.asks!.hours / 24, 0);
		const temps = new Map(asked.flatMap((r) => [...r.sent]));
		if (days === 3 && asked.every((r) => r.answer.kind === 'ok') && temps.size > 0) {
			whole.set(id, { temps, at: asked.at(-1)!.endedAt! });
		}
	}
	return whole;
}

/** Every rule on attempts and on what they store, whatever jobs ran in whatever slots. */
function checkRules(sim: Sim, { jobs }: Scenario) {
	const { runs, requests } = sim;
	const slots = new Map<number, Run[]>();
	for (const run of runs) {
		const key = ms(run.scheduledSlot);
		slots.set(key, [...(slots.get(key) ?? []), run]);
	}

	const stored = new Map<string, number>();
	const fetches = new Map<string, { slot: number; at: number }>();
	const slotPoints = new Map<number, Set<string>>();
	for (const run of [...runs].sort(
		(a, b) => ms(a.finishedAt ?? a.startedAt) - ms(b.finishedAt ?? b.startedAt)
	)) {
		const key = ms(run.scheduledSlot);
		const had = slotPoints.get(key) ?? new Set<string>();
		const asked = requestsOf(sim, run);
		const name = `attempt ${run.attempt} of the slot of ${clockTime(key)}`;
		for (const { asks } of asked) {
			assert(
				!asks || !had.has(asks.pointId),
				`${name} asks again for ${asks?.pointId}, which the slot has`
			);
		}
		const killed = asked.some((r) => r.answer.kind === 'killed');
		assert(killed === (run.status === null), `${name} has the status ${run.status}`);
		if (killed) continue;

		const whole = wholePoints(asked);
		for (const [id, { temps, at }] of whole) {
			had.add(id);
			fetches.set(id, { slot: key, at });
			for (const [seconds, temp] of temps) stored.set(`${id} ${seconds}`, temp);
		}
		slotPoints.set(key, new Set(had));
		const after = sim.stored.find((s) => s.run === run.id)!;
		assert(
			sameMap(after.temps, stored),
			`${name} leaves other values than the latest fetch of each hour`
		);
		for (const id of ids) {
			const row = after.fetches.get(id);
			const expected = fetches.get(id);
			assert(
				(row && ms(row.fetchedAt)) === expected?.at &&
					(row && ms(row.scheduledSlot)) === expected?.slot,
				`${id} was last fetched at ${row && clockTime(ms(row.fetchedAt))}, not ${expected && clockTime(expected.at)}`
			);
		}
		const status = had.size === ids.length ? 'ok' : had.size === 0 ? 'failed' : 'partial';
		assert(run.status === status, `${name} is ${run.status} with ${had.size} of 2 Points`);
		assert(
			run.slotPoints === had.size,
			`${name} records ${run.slotPoints} Points, not ${had.size}`
		);
		assert(
			run.fetchedPoints === whole.size,
			`${name} records ${run.fetchedPoints} fetched, not ${whole.size}`
		);
		checkAnswers(sim, run, asked, had, name);
	}

	// The page's cache takes the highest id of a run with a status as the newest state.
	const finishedRuns = sim.stored.map((s) => s.run);
	assert(
		finishedRuns.every((id, i) => i === 0 || id > finishedRuns[i - 1]),
		`the runs finish in the order ${finishedRuns}, not in that of their ids`
	);

	for (const [key, attempts] of slots) checkSlot(key, attempts);
	for (const job of jobs) checkJob(sim, job);
	for (const a of requests) {
		for (const b of requests) {
			if (a.job === b.job || a.sentAt > b.sentAt) continue;
			const gap = b.sentAt - (a.endedAt ?? a.sentAt);
			assert(gap >= 61 * SECOND, `${a.job} and ${b.job} send requests ${gap} ms apart, under 61 s`);
		}
	}
}

/** What an attempt does with TMD's answers: 401 and 429 stop it, 500 fails one Point. */
function checkAnswers(sim: Sim, run: Run, asked: Request[], had: Set<string>, name: string) {
	const deadline = ms(run.startedAt) + 10 * MINUTE;
	assert(asked.length > 0, `${name} asks nothing`);
	for (const { sentAt } of asked) {
		assert(
			sentAt < deadline,
			`${name} sends a request ${minutes(sentAt - ms(run.startedAt))} after its start`
		);
	}
	const refused = asked.some(is(401));

	let waits = 0;
	let gaveUp = false;
	asked.forEach((request, i) => {
		if (!is(429)(request) || request.answer.kind !== 'status') return;
		const { retryAfter } = request.answer;
		const wait = retryAfter === undefined ? MINUTE : Number(retryAfter) * SECOND;
		const next = asked[i + 1];
		if (next) {
			waits++;
			assert(
				next.sentAt - request.endedAt! === wait,
				`${name} asks again ${next.sentAt - request.endedAt!} ms after a 429 that means ${wait} ms`
			);
			assert(
				next.asks?.pointId === request.asks?.pointId && next.asks?.date === request.asks?.date,
				`${name} moves on after a 429 instead of asking again`
			);
		} else {
			gaveUp = true;
			assert(
				waits === 5 || request.endedAt! + wait >= deadline,
				`${name} gives up on a 429 after ${waits} waits, though it may wait ${wait} ms`
			);
		}
	});
	assert(waits <= 5, `${name} waits on 429 ${waits} times, more than 5`);

	const range = asked.filter((r) => r.asks === null).at(-1);
	const overtime = ms(run.finishedAt!) >= deadline;
	if (!refused && !gaveUp && !overtime && range?.answer.kind === 'ok') {
		const skipped = ids.filter((id) => !had.has(id) && !asked.some((r) => r.asks?.pointId === id));
		assert(skipped.length === 0, `${name} never asks for ${skipped}`);
	}
	const { error } = run;
	assert(
		!refused || (error?.includes('HTTP 401') ?? false),
		`${name} does not record its HTTP 401 but ${error}`
	);
	assert(
		(error === null) === (had.size === ids.length),
		`${name} with ${had.size} of 2 Points records the error ${error}`
	);
}

/** The slot's own rules: how many attempts, when each starts, and when the slowest ends. */
function checkSlot(slot: number, attempts: Run[]) {
	const name = (run: Run) => `attempt ${run.attempt} of the slot of ${clockTime(slot)}`;
	assert(
		attempts.length <= 3,
		`the slot of ${clockTime(slot)} has ${attempts.length} attempts, more than 3`
	);
	attempts.forEach((run, i) => {
		assert(run.attempt === i + 1, `attempt ${i + 1} is recorded as attempt ${run.attempt}`);
		const since = ms(run.startedAt) - slot;
		assert(
			since >= 0 && since <= 48 * MINUTE,
			`${name(run)} starts ${minutes(since)} after its slot`
		);
		if (run.finishedAt) {
			const end = ms(run.finishedAt) + lockWait;
			assert(
				end <= slot + HOUR - 61 * SECOND,
				`${name(run)} may end at ${clockTime(end)}, under 61 s before the next slot`
			);
			const took = end - ms(run.startedAt);
			assert(took < 12 * MINUTE, `${name(run)} may take ${minutes(took)}, past its lease`);
		}
		for (const earlier of attempts.slice(0, i)) {
			assert(earlier.status !== 'ok', `${name(run)} starts though the slot has every Point`);
			const gap = ms(run.startedAt) - ms(earlier.finishedAt ?? earlier.startedAt);
			if (earlier.finishedAt) {
				assert(
					gap >= 5 * MINUTE,
					`${name(run)} starts ${minutes(gap)} after attempt ${earlier.attempt} ended`
				);
			} else {
				assert(
					gap >= 12 * MINUTE,
					`${name(run)} starts ${minutes(gap)} after attempt ${earlier.attempt}, which holds the slot`
				);
			}
		}
	});
}

/** Why a job ends or makes no attempt, and its exit code. */
function checkJob(sim: Sim, { name, startsAt, oversleepsMs = 0 }: JobSpec) {
	const result = sim.results.get(name);
	const last = sim.runs.findLast((run) => run.job === name);
	if (!result) {
		assert(last?.status === null, `${name} never returned`);
		return;
	}
	const at = last ? ms(last.finishedAt!) + 5 * MINUTE + oversleepsMs : startsAt;
	const jobSlot = startsAt - (startsAt % HOUR);
	const before = sim.runs.filter(
		(run) => ms(run.scheduledSlot) === jobSlot && ms(run.startedAt) <= at
	);
	const asked = sim.requests.filter((r) => r.job === name);
	const refusal = asked.findIndex(is(401));
	const unauthorized = refusal !== -1;
	assert(!unauthorized || refusal === asked.length - 1, `${name} asks again after HTTP 401`);
	// An attempt that ends at this very instant may have ended just before or just after.
	const reasons = [at, at - 1].map((until) => refusalAt(jobSlot, before, at, until));
	assert(
		unauthorized || reasons.some((reason) => reason !== null),
		`${name} stops at ${clockTime(at)} though its slot could have another attempt`
	);
	if (result.refused) {
		const { refused } = result.refused;
		assert(reasons.includes(refused), `${name} is refused as ${refused}, not ${reasons[0]}`);
	}
	const isLast = last === before.at(-1);
	const failed = unauthorized || (last?.status === 'failed' && isLast);
	assert(
		result.failed === failed,
		`${name} exits ${Number(result.failed)} after ${last?.status ?? 'no attempt'}${isLast ? '' : ' and an attempt of another job'}`
	);
}

/** Why the slot has no attempt to give at `at`, when it knows the results recorded by `until`. */
function refusalAt(slot: number, runs: Run[], at: number, until: number): string | null {
	const ended = runs.filter((run) => run.finishedAt && ms(run.finishedAt) <= until);
	if (ended.some((run) => run.status === 'ok')) return 'complete';
	if (runs.length >= 3) return 'no-attempt-left';
	if (runs.some((run) => !ended.includes(run) && at - ms(run.startedAt) < 12 * MINUTE)) {
		return 'busy';
	}
	const nextStart = Math.max(at, ...ended.map((run) => ms(run.finishedAt!) + 5 * MINUTE));
	if (nextStart > slot + 48 * MINUTE) return 'outside-window';
	return nextStart > at ? 'too-soon' : null;
}

function assert(ok: boolean, message: string): asserts ok {
	if (!ok) throw new Error(message);
}

const sameMap = <K, V>(a: Map<K, V>, b: Map<K, V>) =>
	a.size === b.size && [...a].every(([key, value]) => b.get(key) === value);

const pick = <T>(choose: Choose, options: readonly T[], label: (option: T) => string): T =>
	options[choose(options.map(label))];

describe('the hourly attempts of one job', () => {
	it('keep every rule at every start, whatever each request answers', async () => {
		// From minute 38 the third attempt falls on minute 48 exactly; 1 ms later it is too late.
		const offsets = [0, 38 * MINUTE, 38 * MINUTE + 1, 48 * MINUTE, 48 * MINUTE + 1, HOUR - 1];
		const attempts = new Set<string>();
		const { runs } = await explore(async (choose) => {
			const offset = pick(choose, offsets, (o) => `the job starts ${minutes(o)} after the slot`);
			const sim = await run(choose, {
				jobs: [{ name: 'job', startsAt: slot + offset }],
				answers: () => [OK, FAILED]
			});
			attempts.add(`${minutes(offset)}: ${sim.runs.length}`);
		});
		console.info(`hourly, one job: ${runs} paths`);
		expect([...attempts].sort()).toEqual(
			[
				'0 min 0 s: 1',
				'0 min 0 s: 2',
				'0 min 0 s: 3',
				'38 min 0 s: 1',
				'38 min 0 s: 2',
				'38 min 0 s: 3',
				'38 min 0.001 s: 1',
				'38 min 0.001 s: 2',
				'48 min 0 s: 1',
				'48 min 0.001 s: 0',
				'59 min 59.999 s: 0'
			].sort()
		);
	}, 120_000);

	it('keep every rule for every kind of answer in the first attempt, and for HTTP 401 in a retry', async () => {
		const { runs } = await explore(async (choose) => {
			await run(choose, {
				jobs: [{ name: 'job', startsAt: slot }],
				answers: ({ sentAt }, before) => {
					if (before.some((r) => r.sentAt >= slot && sentAt - r.endedAt! >= 5 * MINUTE)) {
						return [OK, FAILED, REFUSED];
					}
					const waited = before.some(is(429));
					return [OK, FAILED, REFUSED, ...(waited ? [] : [limited(), limited('600')])];
				}
			});
		});
		console.info(`hourly, every kind of answer: ${runs} paths`);
		expect(runs).toBeGreaterThan(1000);
	}, 120_000);

	it('end 61 s before the next slot from minute 48, however slow TMD is', async () => {
		let slowest = 0;
		const { runs } = await explore(async (choose) => {
			const sim = await run(choose, {
				jobs: [
					{ name: 'late job', startsAt: slot + 48 * MINUTE },
					{ name: 'next timer job', startsAt: slot + HOUR }
				],
				answers: ({ job, sentAt }) => {
					if (job === 'next timer job') return [OK];
					// The longest wait it may still take: its next request starts 1 ms before the deadline.
					const left = slot + 58 * MINUTE - 1 - sentAt;
					return [OK, HANGS, limited(String(Math.floor(left / SECOND)), left % SECOND)];
				}
			});
			const [late, next] = sim.runs;
			slowest = Math.max(slowest, ms(late.finishedAt!));
			assert(next.status === 'ok', `the next slot ends ${next.status}`);
		});
		console.info(
			`hourly, slow from minute 48: ${runs} paths, the slowest ends ${clockTime(slowest)}`
		);
		expect(runs).toBeGreaterThan(100);
		expect(slowest).toBe(slot + 58 * MINUTE - 1 + REQUEST_TIMEOUT_MS);
	}, 120_000);
});

/** What a whole attempt gets: one choice at its range check, for scenarios with more than one job. */
const PLANS = ['every Point', 'one Point', 'nothing', 'killed'] as const;
function planned(choose: Choose, takesMs: number, offered = PLANS.slice(0, 3)) {
	const plans = new Map<string, (typeof PLANS)[number]>();
	return ({ job, asks, sentAt }: Pick<Request, 'job' | 'asks' | 'sentAt'>): Answer[] => {
		if (asks === null) {
			plans.set(
				job,
				pick(choose, offered, (p) => `${job} at ${clockTime(sentAt)} gets ${p}`)
			);
		}
		const plan = plans.get(job)!;
		if (plan === 'killed') return [KILLED];
		const fails = plan === 'nothing' || (plan === 'one Point' && asks?.pointId === ids[1]);
		return [{ ...(fails ? FAILED : OK), takesMs }];
	};
}

describe('several hourly jobs', () => {
	// A whole attempt takes 50 s here and one that gets nothing 10 s, so the timer's first retry comes
	// due 5 min 50 s or 5 min 10 s after the slot.
	const offsets = [
		0,
		25 * SECOND,
		50 * SECOND,
		5 * MINUTE + 10 * SECOND,
		5 * MINUTE + 50 * SECOND - 1,
		5 * MINUTE + 50 * SECOND,
		6 * MINUTE,
		12 * MINUTE,
		47 * MINUTE
	];

	it('keep every rule when a manual run meets the timer job and the next slot follows', async () => {
		const refusals = new Set<string>();
		const { runs } = await explore(async (choose) => {
			const offset = pick(
				choose,
				offsets,
				(o) => `a manual job starts ${minutes(o)} after the slot`
			);
			const plan = planned(choose, 10 * SECOND);
			const sim = await run(choose, {
				jobs: [
					{ name: 'timer job', startsAt: slot },
					{ name: 'manual job', startsAt: slot + offset },
					{ name: 'next timer job', startsAt: slot + HOUR }
				],
				answers: (request) => (request.job === 'next timer job' ? [OK] : plan(request))
			});
			for (const { refused } of sim.results.values()) if (refused) refusals.add(refused.refused);
			assert(sim.runs.at(-1)?.job === 'next timer job', 'the next slot has no attempt');
		});
		console.info(`hourly, a manual run meets the timer job: ${runs} paths`);
		expect(runs).toBeGreaterThan(100);
		expect([...refusals].sort()).toEqual(['busy', 'complete', 'no-attempt-left', 'too-soon']);
	}, 120_000);

	it('keep every rule when a job wakes late for its retry, alone or beside a manual run', async () => {
		// The timer's attempt gets nothing by minute 43, so its retry is due at minute 48 exactly, or it
		// gets one Point by 43:40 and the slot has no time for another attempt.
		const late = [0, 1, 5 * SECOND, MINUTE, 5 * MINUTE];
		const starts = [null, 46 * MINUTE, 48 * MINUTE, 48 * MINUTE + 5 * SECOND, 50 * MINUTE];
		const ends = new Set<string>();
		const { runs } = await explore(async (choose) => {
			const oversleepsMs = pick(choose, late, (o) => `the timer job wakes ${minutes(o)} late`);
			const offset = pick(choose, starts, (o) =>
				o === null ? 'no manual job' : `a manual job starts ${minutes(o)} after the slot`
			);
			const timer = planned(choose, 10 * SECOND);
			const manual = planned(choose, 10 * SECOND, [...PLANS]);
			const sim = await run(choose, {
				jobs: [
					{ name: 'timer job', startsAt: slot + 43 * MINUTE - 10 * SECOND, oversleepsMs },
					...(offset === null ? [] : [{ name: 'manual job', startsAt: slot + offset }]),
					{ name: 'next timer job', startsAt: slot + HOUR }
				],
				answers: (request) => {
					if (request.job === 'next timer job') return [OK];
					return request.job === 'manual job' ? manual(request) : timer(request);
				}
			});
			const { attempts, refused, failed } = sim.results.get('timer job')!;
			if (refused && attempts.length > 0) ends.add(`${refused.refused}, exit ${Number(failed)}`);
			assert(sim.runs.at(-1)?.job === 'next timer job', 'the next slot has no attempt');
		});
		console.info(`hourly, a late wake-up: ${runs} paths`);
		expect([...ends].sort()).toEqual([
			'busy, exit 0',
			'complete, exit 0',
			'outside-window, exit 0',
			'outside-window, exit 1'
		]);
	}, 120_000);

	it('keep every rule when a job is killed in any request, and the next slot is free', async () => {
		const retries = [12 * MINUTE - 1, 12 * MINUTE, 20 * MINUTE];
		let turnedAway = 0;
		const { runs } = await explore(async (choose) => {
			const startsAt =
				slot + pick(choose, [0, 36, 48], (m) => `the job starts at minute ${m}`) * MINUTE;
			const later = pick(choose, retries, (o) => `a manual job starts ${minutes(o)} later`);
			const deadly = pick(choose, [1, 2, 3, 4, 5], (n) => `request ${n} of the job is its last`);
			const plan = planned(choose, 10 * SECOND);
			const sim = await run(choose, {
				jobs: [
					{ name: 'job', startsAt },
					{ name: 'manual job', startsAt: startsAt + later },
					{ name: 'next timer job', startsAt: slot + HOUR }
				],
				answers: (request, before) => {
					if (request.job === 'next timer job') return [OK];
					if (request.job === 'manual job') return plan(request);
					return before.filter((r) => r.job === 'job').length + 1 === deadly ? [KILLED] : [OK];
				}
			});
			const refused = sim.results.get('manual job')?.refused?.refused;
			if (startsAt + later < slot + 48 * MINUTE) {
				assert(
					(refused === 'busy') === later < 12 * MINUTE,
					`the manual job is refused: ${refused}`
				);
				if (refused === 'busy') turnedAway++;
			}
			const next = sim.runs.find((r) => ms(r.scheduledSlot) === slot + HOUR);
			assert(
				next !== undefined && ms(next.startedAt) === slot + HOUR && next.status !== null,
				'the next slot does not start on time'
			);
		});
		console.info(`hourly, a killed job: ${runs} paths, ${turnedAway} with a job turned away`);
		expect(turnedAway).toBeGreaterThan(0);
	}, 120_000);
});

describe('the Current Forecast over several slots', () => {
	// 12:00 and 19:00 of one day, 00:00 and 13:00 of the next. checkRules compares what is stored
	// after each attempt with the latest whole fetch of each Point and hour.
	const starts = [2 * HOUR, 9 * HOUR, 14 * HOUR, 27 * HOUR].map((offset) => slot + offset);

	it('holds the latest fetch of each hour, and past days stay as they were', async () => {
		const OUTCOMES = ['is fetched', 'fails its first request', 'fails its second request'] as const;
		let pastDayKept = 0;
		const { runs } = await explore(async (choose) => {
			const ranges = new Map<number, number>();
			const outcomes = new Map<number, (typeof OUTCOMES)[number]>();
			const slotOf = (at: number) => at - (at % HOUR);
			const sim = await run(choose, {
				jobs: starts.map((startsAt) => ({ name: `job of ${clockTime(startsAt)}`, startsAt })),
				rangeStart: (at) => ranges.get(slotOf(at))!,
				answers: ({ asks, sentAt }) => {
					const key = slotOf(sentAt);
					if (asks === null && !ranges.has(key)) {
						const from = pick(
							choose,
							[midnight(key) + 8 * HOUR, key],
							(first) => `TMD starts at ${clockTime(first)} in the slot of ${clockTime(key)}`
						);
						ranges.set(key, from);
						outcomes.set(
							key,
							pick(choose, OUTCOMES, (o) => `${ids[0]} ${o}`)
						);
					}
					if (asks?.pointId !== ids[0]) return [OK];
					const failing = asks.hours === 48 ? OUTCOMES[1] : OUTCOMES[2];
					return [outcomes.get(key) === failing ? FAILED : OK];
				}
			});
			const firstDay = (temps: Map<string, number>) =>
				new Map(
					[...temps].filter(([key]) => Number(key.split(' ')[1]) * SECOND < midnight(starts[2]))
				);
			const lastOfDay = sim.stored.findLast(
				(s) => ms(sim.runs[s.run - 1].startedAt) < midnight(starts[2])
			)!;
			const past = firstDay(lastOfDay.temps);
			assert(
				sameMap(firstDay(sim.stored.at(-1)!.temps), past),
				'a later day changed the History of the first'
			);
			if (past.size > 0) pastDayKept++;
		});
		console.info(`hourly, four slots: ${runs} paths, ${pastDayKept} with a past day`);
		expect(runs).toBe(6 ** 4);
		expect(pastDayKept).toBeGreaterThan(0);
	}, 120_000);
});

describe('the step after an HTTP 429', () => {
	it('waits or stops by the rule at every bound', () => {
		const deadline = slot + 10 * MINUTE;
		let checked = 0;
		for (const retryAfterMs of [null, 0, 1000, 60_000, 599_000, 600_000]) {
			for (const left of [0, 1, 1001, 59_999, 60_000, 60_001, 600_000]) {
				for (let waits = 0; waits <= 7; waits++) {
					const wait = retryAfterMs ?? MINUTE;
					const step = stepAfterProblem(
						{ kind: 'rate-limited', retryAfterMs, message: '' },
						{ waits, at: new Date(deadline - left), deadline: new Date(deadline) }
					);
					expect(step, `Retry-After ${retryAfterMs}, ${left} ms left, ${waits} waits`).toEqual(
						waits < 5 && wait < left
							? { kind: 'wait-and-ask-again', ms: wait }
							: { kind: 'give-up', stop: 'rate-limit' }
					);
					checked++;
				}
			}
		}
		expect(checked).toBe(6 * 7 * 8);
	});
});
