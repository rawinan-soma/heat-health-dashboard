// The mutants of the day after tomorrow from WeatherAPI (#87), run by mutants.mjs. Their names start
// with `weatherapi:`.
const data = 'src/lib/server/testing/schedules/data-state.schedules.test.ts';
const readerWriter = 'src/lib/server/testing/schedules/reader-writer.schedules.test.ts';
const dashboardTest = 'src/lib/server/dashboard.test.ts';
const jobTest = 'src/lib/server/fetch/weatherapi-fetch.test.ts';
const clientTest = 'src/lib/server/fetch/weatherapi.test.ts';
const entryTest = 'src/lib/server/fetch/fetch-tmd.test.ts';
const dashboard = 'src/lib/server/dashboard.ts';
const job = 'src/lib/server/fetch/weatherapi-fetch.ts';
const client = 'src/lib/server/fetch/weatherapi.ts';
const entry = 'src/lib/server/fetch/fetch-tmd.ts';

const everyState = 'follows the rules in every data state';
const betweenRequests = 'when an attempt finishes between two requests';

export const weatherApiMutants = [
	{
		name: 'weatherapi: the cache ignores its finished Fetch Runs',
		file: dashboard,
		find: 'cached.latestWeatherApiRunId === probe.latestWeatherApiRunId &&',
		replace: '',
		check: data,
		test: betweenRequests,
		expect: /then WeatherAPI answers/
	},
	{
		name: 'weatherapi: the cache ignores one of its values expiring',
		file: dashboard,
		find: 'earliest([...expiries.values(), ...expiriesOf(weatherApi?.values() ?? [])])',
		replace: 'earliest(expiries.values())',
		check: dashboardTest,
		test: 'is gone 1 ms after 24 hours',
		expect: /FAIL .*is gone 1 ms after 24 hours/
	},
	{
		name: 'weatherapi: a value shows after its 24 hours',
		file: dashboard,
		find: '.filter(([, { expiry }]) => now <= expiry)',
		replace: '',
		check: dashboardTest,
		test: 'is gone 1 ms after 24 hours',
		expect: /FAIL .*is gone 1 ms after 24 hours/
	},
	{
		name: 'weatherapi: a value expires at its fetch + 24 h instead of after it',
		file: dashboard,
		find: '.filter(([, { expiry }]) => now <= expiry)',
		replace: '.filter(([, { expiry }]) => now < expiry)',
		check: dashboardTest,
		test: 'is gone 1 ms after 24 hours',
		expect: /FAIL .*is gone 1 ms after 24 hours/
	},
	{
		name: 'weatherapi: a value of another day shows after midnight',
		file: dashboard,
		find: '\t\t.where(eq(weatherapiPointDay.dateBkk, date))\n',
		replace: '',
		check: data,
		test: everyState,
		expect: /AssertionError: .*now/
	},
	{
		name: 'weatherapi: TMD fills the day after tomorrow',
		file: dashboard,
		find: '[...trendDates, ...tmdDates], new Set(',
		replace: '[...trendDates, ...shownDates], new Set(',
		also: [
			[
				'weatherApi && provinces.map(({ point }) => weatherApi.get(point.dist_code) ?? null)',
				'weatherApi && provinces.map(({ point }, i) => weatherApi.get(point.dist_code) ?? forecastOn(shownDates[2])[i])'
			],
			['.filter((day) => day !== null))', '.filter((day) => day?.expiry))']
		],
		check: data,
		test: everyState,
		expect: /AssertionError: .*now[\s\S]*\+\s+"nationalHeatIndex"[\s\S]*"source": "weatherapi"/
	},
	{
		name: 'weatherapi: the first expiry ignores its values',
		file: dashboard,
		find: '\t\t\t...expiriesOf((weatherApiDays ?? []).filter((day) => day !== null))\n',
		replace: '',
		check: data,
		test: everyState,
		expect: /AssertionError: .*now[\s\S]*"firstExpiry"/
	},
	{
		name: 'weatherapi: a value of its own keeps the banner away',
		file: dashboard,
		find: 'fetchFailedBanner: expiries.size === 0',
		replace: 'fetchFailedBanner: expiries.size === 0 && !weatherApi?.size',
		check: data,
		test: everyState,
		expect: /AssertionError: .*now[\s\S]*"fetchFailedBanner"/
	},
	{
		name: 'weatherapi: the values are stored in a transaction that finishes no Fetch Run',
		file: job,
		find: '\t\t\tconst slotPoints = points.length - missing.length + fetched.length;\n',
		replace:
			"\t\t\tdb.$client.exec('COMMIT; BEGIN IMMEDIATE');\n\t\t\tconst slotPoints = points.length - missing.length + fetched.length;\n",
		check: jobTest,
		test: 'leaves neither values nor a result when the write of the run fails',
		expect: /FAIL .*leaves neither values nor a result/
	},
	{
		name: 'weatherapi: the values are committed before the attempt that brought them',
		file: job,
		find: '): AttemptResult {\n\treturn db.transaction(\n',
		replace:
			'): AttemptResult {\n\tdb.transaction((tx) => {\n\t\tfor (const { point, highs, fetchedAt } of fetched) {\n\t\t\tconst day = { dateBkk: dayAfterTomorrow(slot), ...highs, scheduledSlot: slot, fetchedAt };\n\t\t\ttx.insert(weatherapiPointDay).values({ pointId: point.dist_code, ...day }).onConflictDoUpdate({ target: weatherapiPointDay.pointId, set: day }).run();\n\t\t}\n\t});\n\treturn db.transaction(\n',
		check: readerWriter,
		test: 'while WeatherAPI replaces older values',
		expect: /writes values without finishing a Fetch Run/
	},
	{
		name: 'weatherapi: a day that lacks a midday hour is stored',
		file: job,
		find: 'if (lacking.length === 0) return highsOf(hours);',
		replace: 'if (hours.length > 0) return highsOf(hours);',
		check: jobTest,
		test: 'stores nothing when its answer lacks',
		expect: /FAIL .*stores nothing when its answer lacks/
	},
	{
		name: 'weatherapi: a retry asks for every Point again',
		file: job,
		find: '(point) => !has.has(point.dist_code)',
		replace: '() => true || has',
		check: jobTest,
		test: 'is asked for again alone',
		expect: /FAIL .*is asked for again alone/
	},
	{
		name: 'weatherapi: a slot may send one request over its share of the month',
		file: job,
		find: 'Math.floor(100_000 / (31 * 24))',
		replace: 'Math.ceil(100_000 / (31 * 24))',
		check: jobTest,
		test: 'the monthly quota',
		expect: /FAIL .*fits the slots of the longest month/
	},
	{
		name: 'weatherapi: an attempt ignores the requests the slot already sent',
		file: job,
		find: 'MAX_SLOT_REQUESTS - attempts.reduce((sum, run) => sum + run.requests, 0)',
		replace: 'MAX_SLOT_REQUESTS',
		check: jobTest,
		test: 'the monthly quota',
		expect: /FAIL .*leaves a slot 134 requests/
	},
	{
		name: 'weatherapi: an attempt that outlived its lease stores its values',
		file: job,
		find: 'if (!holdsLease(startedAt, finishedAt)) {',
		replace: 'if (finishedAt < startedAt) {',
		check: jobTest,
		test: 'stores nothing in an attempt that outlived its lease',
		expect: /FAIL .*outlived its lease/
	},
	{
		name: 'weatherapi: an attempt asks for 10 minutes',
		file: job,
		find: 'ATTEMPT_DEADLINE_MS = 2 * 60 * 1000',
		replace: 'ATTEMPT_DEADLINE_MS = 10 * 60 * 1000',
		check: jobTest,
		test: 'its deadline, 2 minutes after its start',
		expect: /FAIL .*its deadline, 2 minutes after its start/
	},
	{
		name: 'weatherapi: values over 24 hours old stay in the database',
		file: job,
		find: '\tdb.delete(weatherapiPointDay).where(lt(weatherapiPointDay.fetchedAt, oldest)).run();\n',
		replace: '',
		check: jobTest,
		test: 'values over 24 hours old',
		expect: /FAIL .*are deleted when/
	},
	{
		name: 'weatherapi: a value is deleted at exactly 24 hours',
		file: job,
		find: 'lt(weatherapiPointDay.fetchedAt, oldest)',
		replace: 'lt(weatherapiPointDay.fetchedAt, new Date(oldest.getTime() + 1))',
		check: jobTest,
		test: 'values over 24 hours old',
		expect: /FAIL .*stay at exactly 24 hours/
	},
	{
		name: 'weatherapi: HTTP 403 is asked again',
		file: client,
		find: 'status === 401 || status === 403',
		replace: 'status === 401',
		check: jobTest,
		test: 'what ends an attempt',
		expect: /FAIL .*HTTP 403: it asks nothing more/
	},
	{
		name: 'weatherapi: more than 10 requests arrive in a second',
		file: client,
		find: 'windowMs: 1100',
		replace: 'windowMs: 900',
		check: clientTest,
		test: 'lets at most 10 requests arrive in any second',
		expect: /FAIL .*lets at most 10 requests/
	},
	{
		name: 'weatherapi: a throw of its job ends the TMD fetch',
		file: entry,
		find: '.catch((error) => console.log(`${LOG} stopped: ${error.message}`))',
		replace: '',
		check: entryTest,
		test: 'leaves TMD and the exit code alone when it throws',
		expect: /FAIL .*leaves TMD and the exit code alone when it throws/
	},
	{
		name: 'weatherapi: both jobs of a process share one stopped clock',
		file: entry,
		find: 'const weatherApiClock = clockFromEnv();',
		replace: 'const weatherApiClock = clock;',
		check: entryTest,
		test: 'keeps the deadline of each job on its own clock',
		expect: /FAIL .*keeps the deadline of each job on its own clock/
	}
];
