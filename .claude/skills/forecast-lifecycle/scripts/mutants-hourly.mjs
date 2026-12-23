// The mutants of the hourly fetch job (#64), run by mutants.mjs. `test` names the one test that must
// fail, so a run does not repeat the whole check.
const check = 'src/lib/server/testing/schedules/hourly-attempts.schedules.test.ts';
const orderCheck = 'src/lib/server/testing/schedules/hourly-order.schedules.test.ts';
const jobTest = 'src/lib/server/fetch/hourly-fetch.test.ts';
const limiterTest = 'src/lib/server/fetch/rate-limit.test.ts';
const policy = 'src/lib/server/fetch/hourly-policy.ts';
const job = 'src/lib/server/fetch/hourly-fetch.ts';
const limiter = 'src/lib/server/fetch/rate-limit.ts';
const tmd = 'src/lib/server/fetch/tmd.ts';
const tmdTest = 'src/lib/server/fetch/tmd.test.ts';
const request = 'src/lib/server/fetch/request.ts';
const client = 'src/lib/server/db/client.ts';
const readerWriter = 'src/lib/server/testing/schedules/reader-writer.schedules.test.ts';

const everyStart = 'keep every rule at every start';
const everyAnswer = 'keep every rule for every kind of answer';
const slow = 'end 61 s before the next slot';
const twoJobs = 'when a manual run meets the timer job';
const late = 'when a job wakes late for its retry';
const killed = 'when a job is killed in any request';
const merging = 'holds the latest fetch of each hour';
const afterA429 = 'waits or stops by the rule at every bound';

export const hourlyMutants = [
	{
		name: 'hourly: a slot gets a fourth attempt',
		file: policy,
		find: 'attempts.length >= MAX_ATTEMPTS',
		replace: 'attempts.length > MAX_ATTEMPTS',
		check,
		test: twoJobs,
		expect: /has 4 attempts, more than 3|is refused as too-soon, not no-attempt-left/
	},
	{
		name: 'hourly: an attempt may start 1 ms after minute 48',
		file: policy,
		find: 'sinceSlot <= LAST_START_MS',
		replace: 'sinceSlot <= LAST_START_MS + 1',
		check,
		test: everyStart,
		expect: /starts 48 min 0.001 s after its slot/
	},
	{
		name: 'hourly: no attempt may start at exactly minute 48',
		file: policy,
		find: 'sinceSlot <= LAST_START_MS',
		replace: 'sinceSlot < LAST_START_MS',
		check,
		test: everyStart,
		expect: /stops at 10:48:00 though its slot could have another attempt/
	},
	{
		name: 'hourly: a retry starts 4 min after the attempt before',
		file: policy,
		find: 'RETRY_INTERVAL_MS = 5 * 60 * 1000',
		replace: 'RETRY_INTERVAL_MS = 4 * 60 * 1000',
		check,
		test: everyStart,
		expect: /starts 4 min 0 s after attempt 1 ended/
	},
	{
		name: 'hourly: the five minutes hold inside one job only',
		file: policy,
		find: 'if (mayStartAt && at < mayStartAt) {',
		replace: 'if (finishedAt && at < finishedAt) {',
		check,
		test: twoJobs,
		expect: /after attempt \d ended/
	},
	{
		name: 'hourly: a slot with every Point gets another attempt',
		file: policy,
		find: "if (attempts.some((a) => a.status === 'ok')) return { refused: 'complete' };",
		replace: '',
		check,
		test: twoJobs,
		expect: /starts though the slot has every Point|is refused as too-soon, not complete/
	},
	{
		name: 'hourly: an attempt starts while another holds the lease',
		file: policy,
		find: 'finishedAt === null && holdsLease(startedAt, at)',
		replace: 'finishedAt === null && at < startedAt',
		check,
		test: twoJobs,
		expect: /which holds the slot|asks again for|starts .* after attempt \d/
	},
	{
		name: 'hourly: the lease lasts 11 min',
		file: policy,
		find: 'ATTEMPT_LEASE_MS = 12 * 60 * 1000',
		replace: 'ATTEMPT_LEASE_MS = 11 * 60 * 1000',
		check,
		test: killed,
		expect: /starts 11 min 59.999 s after attempt 1, which holds the slot/
	},
	{
		name: 'hourly: the lease still holds at exactly 12 min',
		file: policy,
		find: 'at.getTime() - startedAt.getTime() < ATTEMPT_LEASE_MS',
		replace: 'at.getTime() - startedAt.getTime() <= ATTEMPT_LEASE_MS',
		check,
		test: killed,
		expect: /though its slot could have another attempt|the manual job is refused: busy/
	},
	{
		name: 'hourly: a killed attempt does not count toward the three',
		file: policy,
		find: 'if (attempts.length >= MAX_ATTEMPTS)',
		replace: 'if (attempts.filter((a) => a.finishedAt).length >= MAX_ATTEMPTS)',
		check: jobTest,
		test: 'leaves two attempts to the slot',
		expect: /FAIL .*leaves two attempts to the slot/
	},
	{
		name: 'hourly: an attempt keeps asking after HTTP 401',
		file: policy,
		find: "return { kind: 'give-up', stop: 'unauthorized' };",
		replace: "return { kind: 'give-up', stop: null };",
		check,
		test: everyAnswer,
		expect: /asks again after HTTP 401|exits 0 after partial/
	},
	{
		name: 'hourly: the job tries again after HTTP 401',
		file: policy,
		find: "last.status === 'ok' || last.stoppedBy === 'unauthorized'",
		replace: "last.status === 'ok'",
		check,
		test: everyAnswer,
		expect: /asks again after HTTP 401/
	},
	{
		name: 'hourly: an attempt waits on 429 a sixth time',
		file: policy,
		find: 'waits < MAX_RATE_LIMIT_WAITS',
		replace: 'waits <= MAX_RATE_LIMIT_WAITS',
		check,
		test: afterA429,
		expect: /Retry-After .*, 5 waits/
	},
	{
		name: 'hourly: an attempt waits on 429 past its deadline',
		file: policy,
		find: ' && at.getTime() + ms < deadline.getTime()',
		replace: '',
		check,
		test: afterA429,
		expect: /Retry-After .*, 0 waits/
	},
	{
		name: 'hourly: a 429 without Retry-After waits 1 s',
		file: policy,
		find: 'DEFAULT_RETRY_AFTER_MS = 60 * 1000',
		replace: 'DEFAULT_RETRY_AFTER_MS = 1000',
		check,
		test: everyAnswer,
		expect: /asks again 1000 ms after a 429 that means 60000 ms/
	},
	{
		name: 'hourly: an attempt asks until minute 11',
		file: policy,
		find: 'ATTEMPT_DEADLINE_MS = 10 * 60 * 1000',
		replace: 'ATTEMPT_DEADLINE_MS = 11 * 60 * 1000',
		check,
		test: slow,
		expect: /sends a request 10 min .* after its start|under 61 s before the next slot/
	},
	{
		name: 'hourly: a request times out after 60 s',
		file: policy,
		find: 'REQUEST_TIMEOUT_MS = 30 * 1000',
		replace: 'REQUEST_TIMEOUT_MS = 60 * 1000',
		check,
		test: slow,
		expect: /may end at 10:59:04.999, under 61 s before the next slot/
	},
	{
		name: 'hourly: the client of the entry has a timeout of its own',
		file: tmd,
		find: 'return createTmdApi({ token, clock,',
		replace: 'return createTmdApi({ token, clock, timeoutMs: 60_000,',
		check,
		test: slow,
		expect: /may end at 10:59:04.999, under 61 s before the next slot/
	},
	{
		name: 'hourly: the result waits 60 s for the write lock',
		file: client,
		find: 'busy_timeout = 5000',
		replace: 'busy_timeout = 60000',
		check,
		test: slow,
		expect: /may end at \S+, under 61 s before the next slot/
	},
	{
		name: 'hourly: a request is sent after the deadline',
		file: limiter,
		find: 'if (clock.now().getTime() >= lastStart) return null;',
		replace: '',
		check,
		test: slow,
		expect: /sends a request 10 min .* after its start|under 61 s before the next slot/
	},
	{
		name: 'hourly: every attempt starts with the first Point',
		file: job,
		find: 'inAttemptOrder(points, slot, run.attempt)',
		replace: 'points',
		check: orderCheck,
		test: 'every Point that answers is fetched in any two slots',
		expect: /AssertionError: with the 20 Points from number \d+ hanging/
	},
	{
		name: 'hourly: the attempts of a slot start with the same Point',
		file: job,
		find: 'inAttemptOrder(points, slot, run.attempt)',
		replace: 'inAttemptOrder(points, slot, 1)',
		check: orderCheck,
		test: 'every Point that answers is fetched in any two slots',
		expect: /AssertionError: with the 20 Points from number \d+ hanging/
	},
	{
		name: 'hourly: each slot starts one Point after the slot before',
		file: policy,
		find: 'SLOT_STEP = 10',
		replace: 'SLOT_STEP = 1',
		check: orderCheck,
		test: 'when each request takes 29 s',
		expect: /AssertionError: from slot number \d+/
	},
	{
		name: 'hourly: the rate limit is waited out past the deadline',
		file: limiter,
		find: 'if (freeAt >= lastStart) return null;',
		replace: '',
		check: limiterTest,
		test: 'could not start before its deadline',
		expect: /FAIL .*could not start before its deadline/
	},
	{
		name: 'hourly: a retry asks for every Point again',
		file: job,
		find: '.filter((p) => !has.has(p.dist_code))',
		replace: '.filter(() => has.size >= 0)',
		check,
		test: everyStart,
		expect: /asks again for \d+, which the slot has/
	},
	{
		name: 'hourly: a Point is stored though its second request failed',
		file: job,
		find: "if (answer.kind === 'gave-up') return answer;",
		replace: "if (answer.kind === 'gave-up') return hours.length > 0 ? hours : answer;",
		check,
		test: everyStart,
		expect: /leaves other values than the latest fetch of each hour/
	},
	{
		name: 'hourly: a Point without any hour counts as fetched',
		file: job,
		find: 'return hours.length > 0 ?',
		replace: 'return hours.length >= 0 ?',
		check: jobTest,
		test: 'fails when every request succeeds but holds no hour',
		expect: /FAIL .*fails when every request succeeds but holds no hour/
	},
	{
		name: 'hourly: a fetch removes the hours it does not have',
		file: job,
		find: '\t\t\t\ttx.insert(pointHour)\n',
		replace:
			'\t\t\t\ttx.delete(pointHour).where(eq(pointHour.pointId, point.dist_code)).run();\n\t\t\t\ttx.insert(pointHour)\n',
		check,
		test: merging,
		expect: /leaves other values than the latest fetch of each hour/
	},
	{
		name: 'hourly: an hour keeps its first temperature',
		file: job,
		find: 'tempC: sql`excluded.temp_c`, ',
		replace: '',
		check,
		test: merging,
		expect: /leaves other values than the latest fetch of each hour/
	},
	{
		name: 'hourly: the values are stored before the result, in another transaction',
		file: job,
		find: '\t\t\tconst result = {',
		replace: "\t\t\tdb.$client.exec('COMMIT; BEGIN IMMEDIATE');\n\t\t\tconst result = {",
		check: jobTest,
		test: 'holds neither values nor a result when the write of hourly_fetch_run fails',
		expect: /FAIL .*when the write of hourly_fetch_run fails/
	},
	{
		name: 'hourly: an attempt that outlived its lease stores its values',
		file: job,
		find: 'if (!holdsLease(startedAt, finishedAt)) {',
		replace: 'if (finishedAt < startedAt) {',
		check: jobTest,
		test: 'stores nothing when it wakes up in it',
		expect: /FAIL .*stores nothing when it wakes up in it/
	},
	{
		name: 'hourly: the status describes the attempt, not the slot',
		file: job,
		find: 'status: slotStatus(slotPoints, points.length)',
		replace: 'status: slotStatus(fetched.length, points.length)',
		check,
		test: everyStart,
		expect: /is (failed|partial) with \d of 2 Points/
	},
	{
		name: "hourly: a Point's age counts from the start of its attempt",
		file: job,
		find: 'harvest.fetched.push({ point, hours, fetchedAt: clock.now() });',
		replace:
			'harvest.fetched.push({ point, hours, fetchedAt: new Date(deadline.getTime() - ATTEMPT_DEADLINE_MS) });',
		check,
		test: twoJobs,
		expect: /was last fetched at/
	},
	{
		name: 'hourly: a refused token after some Points exits 0',
		file: job,
		find: "if (last?.stoppedBy === 'unauthorized') return true;",
		replace: '',
		check,
		test: everyAnswer,
		expect: /exits 0 after partial/
	},
	{
		name: 'hourly: a job exits 1 though another job took its slot over',
		file: job,
		find: '(refused === null || refused.slotAttempts === last.attempt)',
		replace: 'true',
		check,
		test: twoJobs,
		expect: /exits 1 after failed and an attempt of another job/
	},
	{
		name: 'hourly: a job that wakes too late exits 1 though another job ran the last attempt',
		file: job,
		find: 'refused.slotAttempts === last.attempt',
		replace: "refused.refused === 'outside-window'",
		check,
		test: late,
		expect: /exits 1 after failed and an attempt of another job/
	},
	{
		name: 'hourly: a job that wakes too late exits 0 though no other job ran',
		file: job,
		find: 'refused === null || refused.slotAttempts === last.attempt',
		replace: 'refused === null',
		check,
		test: late,
		expect: /exits 0 after failed/
	},
	{
		name: 'hourly: a running attempt is not seen after minute 48',
		file: policy,
		find: "	if (attempts.length >= MAX_ATTEMPTS) return { refused: 'no-attempt-left' };\n",
		replace:
			"	if (attempts.length >= MAX_ATTEMPTS) return { refused: 'no-attempt-left' };\n	if (!isInWindow(slot, at)) return { refused: 'outside-window' };\n",
		check,
		test: late,
		expect: /job is refused as outside-window, not busy/
	},
	{
		name: 'hourly: a refused job is told to come back after minute 48',
		file: policy,
		find: 'return isInWindow(slot, mayStartAt)',
		replace: 'return isInWindow(slot, at)',
		check,
		test: late,
		expect: /is refused as too-soon, not outside-window/
	},
	{
		name: 'hourly: a retry that wakes 1 ms early is made then',
		file: job,
		find: 'if (ms <= 0) return;',
		replace: 'if (ms <= 1) return;',
		check: jobTest,
		test: 'are made though the timer wakes a millisecond early',
		expect: /FAIL .*are made though the timer wakes a millisecond early/
	},
	{
		name: 'hourly: an hour of a day that was not asked for is stored',
		file: tmd,
		find: 'if (!hours.every(',
		replace: 'if (hours.length < 0 && !hours.every(',
		check: jobTest,
		test: 'rejects an answer with an hour of a day it did not ask for',
		expect: /FAIL .*rejects an answer with an hour of a day it did not ask for/
	},
	{
		name: 'hourly: an hour with a value no weather has is stored',
		file: tmd,
		find: 'hours: hours.filter((hour) => isTempC(hour.tempC) && isHumidity(hour.humidity))',
		replace: 'hours',
		check: jobTest,
		test: 'leaves only its Province without a value today',
		expect: /FAIL .*leaves only its Province without a value today/
	},
	{
		name: 'hourly: an hour at the limit of what weather has is left out',
		file: request,
		find: 'value >= min && value <= max',
		replace: 'value > min && value < max',
		check: tmdTest,
		test: 'keeps an hour at the limit',
		expect: /FAIL .*keeps an hour at the limit/
	},
	{
		name: 'hourly: the values are stored in a transaction that finishes no Fetch Run',
		file: job,
		find: '\tslotPoints: number\n): AttemptResult {\n',
		replace:
			'\tslotPoints: number\n): AttemptResult {\n\tdb.transaction((tx) => {\n\t\tfor (const { point, hours } of fetched) {\n\t\t\ttx.insert(pointHour).values(hours.map((hour) => hourRow(point, hour))).run();\n\t\t}\n\t});\n',
		check: readerWriter,
		test: 'a retry completes the first slot',
		expect: /writes values without finishing a Fetch Run/
	}
];
