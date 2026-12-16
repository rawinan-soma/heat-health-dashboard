#!/usr/bin/env node
// Breaks the covered code one way at a time, runs the check that guards it, and restores the file.
// Each line must read KILLED: the check failed with the message of the rule that mutant breaks.
// Tests run with --silent, so the paths that known-finding tests print never count as a failure.
// Run from the repository root: node .claude/skills/forecast-lifecycle/scripts/mutants.mjs [words]
// With words, it runs only the mutants whose name contains them.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { hourlyMutants } from './mutants-hourly.mjs';

const SCHEDULES = 'src/lib/server/testing/schedules';
const slot = `${SCHEDULES}/slot-attempts.schedules.test.ts`;
const data = `${SCHEDULES}/data-state.schedules.test.ts`;
const readerWriter = `${SCHEDULES}/reader-writer.schedules.test.ts`;
const policy = 'src/lib/server/fetch/policy.ts';
const runFetch = 'src/lib/server/fetch/run-fetch.ts';
const forecastSet = 'src/lib/server/forecast-set.ts';
const dashboard = 'src/lib/server/dashboard.ts';
const bangkokTime = 'src/lib/server/bangkok-time.ts';
const health = 'src/lib/server/health.ts';
const healthRoute = 'src/routes/health/+server.ts';
const dashboardImage = 'src/lib/server/dashboard-image.ts';
const weatherapi = 'src/lib/server/fetch/weatherapi.ts';
const dashboardTest = 'src/lib/server/dashboard.test.ts';
const healthTest = 'src/lib/server/health.test.ts';
const dashboardImageTest = 'src/lib/server/dashboard-image.test.ts';
const runFetchTest = 'src/lib/server/fetch/run-fetch.test.ts';
const forecastSetTest = 'src/lib/server/forecast-set.test.ts';
const backfillTest = 'src/lib/server/fetch/backfill-history.test.ts';

const mutants = [
	{
		name: 'the cap lets a fifth attempt start',
		file: policy,
		find: 'next.attempt <= MAX_ATTEMPTS &&',
		replace: 'next.attempt <= MAX_ATTEMPTS + 1 &&',
		check: slot,
		expect: /more than 4/
	},
	{
		name: 'an attempt may start at exactly slot + 1 h',
		file: policy,
		find: 'sinceSlot < RETRY_WINDOW_MS',
		replace: 'sinceSlot <= RETRY_WINDOW_MS',
		check: slot,
		expect: /outside its hour/
	},
	{
		name: 'a quota stop leaves the slot to its retries',
		file: policy,
		find: "if (last.status === 'ok' || last.stoppedBy === 'quota') return null;",
		replace: "if (last.status === 'ok') return null;",
		check: slot,
		expect: /attempts again after an attempt that was failed, stopped by quota/
	},
	{
		name: 'a retry starts 14 min after the previous attempt',
		file: policy,
		find: 'RETRY_INTERVAL_MS = 15 * 60 * 1000',
		replace: 'RETRY_INTERVAL_MS = 14 * 60 * 1000',
		check: slot,
		expect: /less than 15 min after its previous attempt/
	},
	{
		name: 'an attempt waits on 429 a sixth time',
		file: policy,
		find: 'rateLimitWaits >= MAX_RATE_LIMIT_WAITS',
		replace: 'rateLimitWaits > MAX_RATE_LIMIT_WAITS',
		check: slot,
		expect: /waits on 429 6 times, more than 5|Retry-After .*, 5 waits/
	},
	{
		name: 'a Retry-After of exactly 60 s stops the attempt',
		file: policy,
		find: 'ms > MAX_RETRY_AFTER_MS',
		replace: 'ms >= MAX_RETRY_AFTER_MS',
		check: slot,
		expect: /Retry-After 60000/
	},
	{
		name: 'requests start 20 a second',
		file: policy,
		find: 'MIN_REQUEST_INTERVAL_MS = 100',
		replace: 'MIN_REQUEST_INTERVAL_MS = 50',
		check: slot,
		expect: /faster than 10 a second/
	},
	{
		name: 'an attempt starts while another holds the lease',
		file: policy,
		find: '(a) => !a.finished && holdsLease(a.startedAt, at)',
		replace: '(a) => !a.finished && holdsLease(a.startedAt, at) && false',
		check: slot,
		expect: /asked by attempts \d+ and \d+ at once|while attempt \d+, started at .*, runs/
	},
	{
		name: 'a finished attempt holds the lease too',
		file: policy,
		find: '(a) => !a.finished && holdsLease(a.startedAt, at)',
		replace: '(a) => holdsLease(a.startedAt, at)',
		check: slot,
		expect: /made no attempt at .*, though the slot had \d+ attempts and none ran/
	},
	{
		name: 'the lease never expires',
		file: policy,
		find: 'return at.getTime() - startedAt.getTime() < ATTEMPT_LEASE_MS;',
		replace: 'return at.getTime() - startedAt.getTime() < Infinity;',
		check: slot,
		expect: /made no attempt, though attempt 1 started 15 min or more before/
	},
	{
		name: 'the lease still holds at exactly 15 min',
		file: policy,
		find: 'return at.getTime() - startedAt.getTime() < ATTEMPT_LEASE_MS;',
		replace: 'return at.getTime() - startedAt.getTime() <= ATTEMPT_LEASE_MS;',
		check: slot,
		expect: /made no attempt, though attempt 1 started 15 min or more before/
	},
	{
		name: 'the lease lasts 14 min',
		file: policy,
		find: 'ATTEMPT_LEASE_MS = 15 * 60 * 1000',
		replace: 'ATTEMPT_LEASE_MS = 14 * 60 * 1000',
		check: slot,
		expect: /while attempt \d+, started at slot \+ 0 min, runs/
	},
	{
		name: 'the cap does not count an unfinished attempt',
		file: policy,
		find: 'const attempt = attempts.length + 1;',
		replace: 'const attempt = attempts.filter((a) => a.finished).length + 1;',
		check: slot,
		expect: /the slot has 5 attempts, more than 4|attempt \d+ is recorded as attempt \d+/
	},
	{
		name: 'startRun reads an unfinished Fetch Run as finished',
		file: runFetch,
		find: 'finished: row.status !== null',
		replace: 'finished: true',
		check: slot,
		expect: /asked by attempts \d+ and \d+ at once|while attempt \d+, started at .*, runs/
	},
	{
		name: 'a full slot is reported as outside the hour and the other way round',
		file: policy,
		find: "attempt > MAX_ATTEMPTS ? 'no-attempt-left' : 'outside-window'",
		replace: "attempt > MAX_ATTEMPTS ? 'outside-window' : 'no-attempt-left'",
		check: slot,
		expect: /a job is turned away by a full slot/
	},
	{
		name: 'startRun records an attempt the slot refused',
		file: runFetch,
		find: "if ('refused' in next) return { ...next, at: startedAt };\n\t\t\tconst { attempt } = next;",
		replace: 'const attempt = attempts.length + 1;',
		check: slot,
		expect:
			/more than 4|asked by attempts \d+ and \d+ at once|while attempt \d+, started at .*, runs/
	},
	{
		name: 'an attempt keeps asking past its deadline',
		file: runFetch,
		find: 'if (clock.now().getTime() >= deadline) return null;',
		replace: '',
		check: runFetchTest,
		expect: /FAIL .*asks nothing more once the attempt passes its 10-minute deadline/
	},
	{
		name: 'a WeatherAPI request has no timeout',
		file: weatherapi,
		find: 'response = await fetch(url, { signal });',
		replace: 'response = await fetch(url);',
		check: runFetchTest,
		expect: /FAIL .*cuts off a request that hangs at its timeout/
	},
	{
		name: 'an attempt keeps asking after 403 code 2007',
		file: runFetch,
		find: "\t\t\tif (step.kind === 'stop-attempt') return step.stop;\n\t\t}\n\t\treturn null;",
		replace: "\t\t\tif (step.kind === 'stop-attempt') stop ??= step.stop;\n\t\t}\n\t\treturn stop;",
		also: [
			[
				'): Promise<AttemptStop | null> => {\n',
				'): Promise<AttemptStop | null> => {\n\t\tlet stop: AttemptStop | null = null;\n'
			]
		],
		check: slot,
		expect: /keeps asking after 403 code 2007|moves on to the next Point after a 429/
	},
	{
		name: 'an attempt keeps the sets that have expired',
		file: runFetch,
		find: '\t\t\ttx.delete(forecastHour)\n\t\t\t\t.where(inArray(forecastHour.scheduledSlot, expiredSlots(tx, finishedAt)))\n\t\t\t\t.run();\n',
		replace: '\t\t\tvoid inArray, expiredSlots;\n',
		check: slot,
		expect: /left the set of .*, expired since/
	},
	{
		name: 'a retry asks again for Points already in the set',
		file: runFetch,
		find: 'const pending = points.filter((point) => !inSet.has(point.dist_code));',
		replace: 'const pending = points.filter(() => inSet.size >= 0);',
		check: slot,
		expect: /asks again for \d+, already in the set/
	},
	{
		name: 'an attempt the quota stopped counts as partial',
		file: policy,
		find: "if (outcome.stoppedBy === 'quota') return 'failed';",
		replace: '',
		check: slot,
		expect: /is (ok|partial), not failed/
	},
	{
		name: 'the expiry delete takes a set at its fetch + 24 h instead of after it',
		file: forecastSet,
		find: '${fetchedAt} >= ${',
		replace: '${fetchedAt} > ${',
		check: forecastSetTest,
		expect: /FAIL .*exactly 24 hours ago/
	},
	{
		name: 'the expiry delete keeps a set up to 999 ms past its expiry',
		file: forecastSet,
		find: '.having(not(since(slotFetchedAt, forecastCutoff(now))));',
		replace:
			'.having(not(since(slotFetchedAt, new Date(Math.floor(forecastCutoff(now).getTime() / 1000) * 1000))));',
		check: slot,
		expect: /left the set of .*, expired since slot \+ 0 min(?! \d)/
	},
	{
		name: 'for the expiry delete, a retry makes the set as new as its newest fetch',
		file: forecastSet,
		find: 'min(${forecastHour.fetchedAt}) filter',
		replace: 'max(${forecastHour.fetchedAt}) filter',
		check: forecastSetTest,
		expect: /FAIL .*though a retry is newer/
	},
	{
		name: 'the expiry delete goes by rows of khet that are no longer Points',
		file: forecastSet,
		find: 'coalesce(${setFetchedAt}, min(${forecastHour.fetchedAt}))',
		replace: 'min(${forecastHour.fetchedAt})',
		check: slot,
		expect: /deleted rows of the set of 2026-04-12T22:30:00.000Z, which had not expired/
	},
	{
		name: 'the expiry delete keeps a slot that holds only khet that are no longer Points',
		file: forecastSet,
		find: 'coalesce(${setFetchedAt}, min(${forecastHour.fetchedAt}))',
		replace: '${setFetchedAt}',
		check: slot,
		expect: /left the set of 2026-04-12T21:00:00.000Z, expired since/
	},
	{
		name: 'the cache ignores finished Fetch Runs',
		file: dashboard,
		find: 'cached.latestRunId === probe.latestRunId &&',
		replace: '',
		check: data,
		expect: /then (the slot|a retry)/
	},
	{
		name: 'the cache ignores a Point expiring',
		file: dashboard,
		find: '(cached.holdsUntil === null || now <= cached.holdsUntil)',
		replace: 'true',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the cache holds until the last Point expires',
		file: dashboard,
		find: 'holdsUntil: earliest(expiries.values())',
		replace:
			'holdsUntil: expiries.size ? new Date(Math.max(...[...expiries.values()].map(Number))) : null',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the cache ignores an unexpired Point without a value expiring',
		file: dashboard,
		find: 'holdsUntil: earliest(expiries.values())',
		replace: 'holdsUntil: dashboard.firstExpiry',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"fetchFailedBanner"/
	},
	{
		name: 'the cache ends at the instant a Point expires instead of after it',
		file: dashboard,
		find: 'now <= cached.holdsUntil',
		replace: 'now < cached.holdsUntil',
		check: dashboardTest,
		expect: /FAIL .*holds until the next Point expires/
	},
	{
		name: 'a page without its first Point is computed on every request',
		file: dashboard,
		find: 'holdsUntil: earliest(expiries.values())',
		replace: 'holdsUntil: expiries.size === 77 ? earliest(expiries.values()) : now',
		check: dashboardTest,
		expect: /FAIL .*holds until the next Point expires/
	},
	{
		name: 'a Point expires at its last fetch + 24 h instead of after it',
		file: dashboard,
		find: '.filter(([, expiry]) => now <= expiry)',
		replace: '.filter(([, expiry]) => now < expiry)',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'a Point is shown 1 ms past 24 h',
		file: dashboard,
		find: 'POINT_TTL_MS = 24 * 60 * 60 * 1000',
		replace: 'POINT_TTL_MS = 24 * 60 * 60 * 1000 + 1',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'today keeps the values of an expired Point',
		file: dashboard,
		find: 'reading: todayDays[index] && provinceReading(todayDays[index])',
		replace: 'reading: ((day) => day && provinceReading(day))(historyOn(today)[index])',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the Outlook keeps the values of an expired Point',
		file: dashboard,
		find: '\t\t\treading: nationalReading(days)\n',
		replace: '\t\t\treading: nationalReading(historyOn(shownDates[index + 1]))\n',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the trend loses the past days of an expired Point',
		file: dashboard,
		find: 'trendReading(historyOn(date))',
		replace: 'trendReading(forecastOn(date))',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading"/
	},
	{
		name: 'a slot with 66 Points sets the Data Time',
		file: dashboard,
		find: 'MIN_DATA_TIME_POINTS = 67',
		replace: 'MIN_DATA_TIME_POINTS = 66',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"dataTime"/
	},
	{
		name: 'a slot with 67 Points does not set the Data Time',
		file: dashboard,
		find: 'MIN_DATA_TIME_POINTS = 67',
		replace: 'MIN_DATA_TIME_POINTS = 68',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"dataTime"/
	},
	{
		name: 'the Data Time counts the Points of one attempt alone',
		file: dashboard,
		find: 'gte(hourlyFetchRun.slotPoints,',
		replace: 'gte(hourlyFetchRun.fetchedPoints,',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"dataTime"/
	},
	{
		name: 'the Data Time goes away when every Point has expired',
		file: dashboard,
		find: 'dataTime: latestDataTime(tx)',
		replace: 'dataTime: expiries.size ? latestDataTime(tx) : null',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"dataTime"/
	},
	{
		name: 'the banner shows as soon as one Point has expired',
		file: dashboard,
		find: 'fetchFailedBanner: expiries.size === 0',
		replace: 'fetchFailedBanner: expiries.size < 77',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"fetchFailedBanner"/
	},
	{
		name: 'the banner shows when unexpired Points have no value',
		file: dashboard,
		find: '\t\tcache.set(db, {',
		replace:
			'\t\tdashboard.fetchFailedBanner = dashboard.firstExpiry === null;\n\t\tcache.set(db, {',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"fetchFailedBanner"/
	},
	{
		name: 'an unexpired khet that is no longer a Point keeps the banner away',
		file: dashboard,
		find: '\t\t.where(\n\t\t\tinArray(\n\t\t\t\tpointFetch.pointId,\n\t\t\t\tpoints.map((point) => point.dist_code)\n\t\t\t)\n\t\t)\n',
		replace: '',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"fetchFailedBanner"/
	},
	{
		name: 'the first expiry counts an unexpired Point without a value',
		file: dashboard,
		find: 'firstExpiry: earliest(withValue.map(({ point }) => expiries.get(point.dist_code)!))',
		replace: 'firstExpiry: earliest(expiries.values())',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"firstExpiry"/
	},
	{
		name: 'the latest Fetch Run may still be running',
		file: dashboard,
		find: '\t\t.where(isNotNull(hourlyFetchRun.status))\n',
		replace: '',
		check: dashboardTest,
		expect: /FAIL .*not one that is still running/
	},
	{
		name: 'the page mixes in the WeatherAPI history',
		file: dashboard,
		find: 'const hours = db.select().from(pointHour).where(inArray(pointHour.dateBkk, dates)).all();',
		replace:
			'const hours = [\n\t\t...db.select().from(pointHour).where(inArray(pointHour.dateBkk, dates)).all(),\n\t\t...db.select().from(historyHour).where(inArray(historyHour.dateBkk, dates)).all()\n\t];',
		also: [
			[
				"import { hourlyFetchRun, pointFetch, pointHour } from './db/schema.ts';",
				"import { historyHour, hourlyFetchRun, pointFetch, pointHour } from './db/schema.ts';"
			]
		],
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the page mixes in the WeatherAPI forecast',
		file: dashboard,
		find: 'const hours = db.select().from(pointHour).where(inArray(pointHour.dateBkk, dates)).all();',
		replace:
			'const hours = [\n\t\t...db.select().from(pointHour).where(inArray(pointHour.dateBkk, dates)).all(),\n\t\t...db.select().from(forecastHour).where(inArray(forecastHour.dateBkk, dates)).all()\n\t];',
		also: [
			[
				"import { hourlyFetchRun, pointFetch, pointHour } from './db/schema.ts';",
				"import { forecastHour, hourlyFetchRun, pointFetch, pointHour } from './db/schema.ts';"
			]
		],
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'a Province shows its highest temperature unrounded',
		file: dashboard,
		find: 'maxTempC: roundTenth(day.maxTempC)',
		replace: 'maxTempC: day.maxTempC',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"maxTempC"/
	},
	{
		name: 'a Province takes its Risk Level from the unrounded Heat Index',
		file: dashboard,
		find: 'riskLevel: riskLevel(provinceHeatIndex),',
		replace: 'riskLevel: riskLevel(day.dailyMaxHeatIndex as never),',
		check: dashboardTest,
		expect: /FAIL .*takes the Risk Level from the rounded Heat Index/
	},
	{
		name: 'the cache reads its key after the read transaction',
		file: dashboard,
		find: '\treturn db.transaction((tx) => {',
		replace: '\tconst dashboard = db.transaction((tx) => {',
		also: [
			[
				'\t\treturn dashboard;\n\t});\n}',
				'\t\treturn dashboard;\n\t});\n\tcache.get(db)!.latestRunId = latestFinishedRun(db)?.id ?? null;\n\treturn dashboard;\n}'
			]
		],
		check: readerWriter,
		expect:
			/FAIL .*page reading .*retry completes the first slot[\s\S]*which no committed state gives/
	},
	{
		name: 'the cache reads the latest Fetch Run before the read transaction',
		file: dashboard,
		find: '\treturn db.transaction((tx) => {\n\t\tconst now = clock();\n\t\tconst latestRun = latestFinishedRun(tx);',
		replace:
			'\tconst latestRun = latestFinishedRun(db);\n\treturn db.transaction((tx) => {\n\t\tconst now = clock();',
		check: readerWriter,
		expect: /runs statements outside its read transaction/
	},
	{
		name: 'the National Heat Index averages rounded Province Heat Indexes',
		file: dashboard,
		find: 'roundHeatIndex(mean((day) => day.dailyMaxHeatIndex))',
		replace: 'roundHeatIndex(mean((day) => roundHeatIndex(day.dailyMaxHeatIndex)))',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"nationalHeatIndex"/
	},
	{
		name: 'a Province without a reading counts as zero in the national means',
		file: dashboard,
		find: 'const read = days.filter((day): day is PointDay => day !== null);',
		replace:
			'const read = days.map((day) => day ?? { dailyMaxHeatIndex: 0, maxTempC: 0 });\n\tif (days.every((day) => day === null)) return null;',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"nationalHeatIndex"/
	},
	{
		name: 'the temperature card shows the highest Province temperature, not the mean',
		file: dashboard,
		find: 'maxTempC: roundTenth(mean((day) => day.maxTempC))',
		replace: 'maxTempC: Math.max(...read.map((day) => day.maxTempC))',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"maxTempC"/
	},
	{
		name: 'Bangkok shows a khet that is no longer a Point',
		file: dashboard,
		find: 'pointDays.get(date)?.get(point.dist_code) ?? null',
		replace:
			"(point.prov_code === '10' ? pointDays.get(date)?.get('1017') : undefined) ?? pointDays.get(date)?.get(point.dist_code) ?? null",
		check: data,
		expect: /AssertionError: .*now[\s\S]*"nationalHeatIndex"/
	},
	{
		name: 'a khet that is no longer a Point fills in for a Bangkok day that does not count',
		file: dashboard,
		find: 'pointDays.get(date)?.get(point.dist_code) ?? null',
		replace:
			"pointDays.get(date)?.get(point.dist_code) ?? (point.prov_code === '10' ? pointDays.get(date)?.get('1017') : undefined) ?? null",
		check: data,
		expect: /AssertionError: .*now[\s\S]*"nationalHeatIndex"/
	},
	{
		name: 'the set counts rows of khet that are no longer Points',
		file: runFetch,
		find: 'inArray(forecastHour.pointId, currentPointIds)',
		replace: 'undefined',
		check: runFetchTest,
		expect: /FAIL .*counts current Points only/
	},
	{
		name: 'complete history counts khet that are no longer Points',
		file: runFetch,
		find: 'inArray(historyHour.pointId, currentPointIds)',
		replace: 'undefined',
		check: backfillTest,
		expect: /FAIL .*counts current Points only/
	},
	{
		name: 'an Outlook day without values shows today instead of no data',
		file: dashboard,
		find: 'reading: nationalReading(days)\n',
		replace: 'reading: nationalReading(days) ?? nationalReading(todayDays)\n',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts without its 10:00 hour',
		file: dashboard,
		find: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18])',
		replace: 'new Set([11, 12, 13, 14, 15, 16, 17, 18])',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts without its 18:00 hour',
		file: dashboard,
		find: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18])',
		replace: 'new Set([10, 11, 12, 13, 14, 15, 16, 17])',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts while it lacks one hour of 10:00 to 18:00',
		file: dashboard,
		find: 'if (!MIDDAY_HOURS.isSubsetOf(held)) continue;',
		replace: 'if (MIDDAY_HOURS.difference(held).size > 1) continue;',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts with any nine hours',
		file: dashboard,
		find: 'if (!MIDDAY_HOURS.isSubsetOf(held)) continue;',
		replace: 'if (held.size < MIDDAY_HOURS.size) continue;',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day needs an hour outside 10:00 to 18:00 too',
		file: dashboard,
		find: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18])',
		replace: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18, 19])',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the Daily Max Heat Index leaves out the hours outside 10:00 to 18:00',
		file: dashboard,
		find: 'dailyMaxHeatIndex: Math.max(...rows.map(',
		replace:
			'dailyMaxHeatIndex: Math.max(...rows.filter((row) => MIDDAY_HOURS.has(hourAt.get(row.timeEpoch)!)).map(',
		check: data,
		expect: /AssertionError: .*now[\s\S]*[hH]eatIndex"/
	},
	{
		name: 'the highest temperature leaves out the hours outside 10:00 to 18:00',
		file: dashboard,
		find: 'maxTempC: Math.max(...rows.map(',
		replace:
			'maxTempC: Math.max(...rows.filter((row) => MIDDAY_HOURS.has(hourAt.get(row.timeEpoch)!)).map(',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"maxTempC"/
	},
	{
		name: "the hour comes from the machine's time zone",
		file: bangkokTime,
		find: 'return wallClockParts(instant).hour;',
		replace: 'return instant.getHours();',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'history is asked for Points whose yesterday is complete',
		file: runFetch,
		find: 'const complete = pointsWithCompleteHistory(db, yesterday);',
		replace:
			'const complete = new Set<string>([...pointsWithCompleteHistory(db, yesterday)].slice(1));',
		check: slot,
		expect: /whose yesterday has 24 hours already/
	},
	{
		name: 'a history answer under 24 hours is kept',
		file: runFetch,
		find: 'if (day.length < HOURS_PER_DAY) return',
		replace: 'if (day.length < HOURS_PER_DAY - 1) return',
		check: slot,
		expect: /a short or failed answer wrote|records \d+ history Points for \d+ complete answers/
	},
	{
		name: 'history is asked after a quota stop',
		file: runFetch,
		find: '\t\tforecastStop ??\n',
		replace: "\t\t(forecastStop === 'quota' ? null : forecastStop) ??\n",
		check: slot,
		expect: /asks history after 403 code 2007|keeps asking after 403 code 2007/
	},
	{
		name: 'a quota stop in history makes the attempt failed',
		file: runFetch,
		find: '\t\t\t\tstoppedBy: forecastStop\n',
		replace: '\t\t\t\tstoppedBy\n',
		check: slot,
		expect: /with \d+ of \d+ Points is failed, not (ok|partial)/
	},
	{
		name: 'the expiry delete removes history too',
		file: runFetch,
		find: '\t\t\ttx.delete(forecastHour)\n',
		replace:
			'\t\t\ttx.delete(historyHour).where(not(gte(historyHour.fetchedAt, forecastCutoff(finishedAt)))).run();\n\t\t\ttx.delete(forecastHour)\n',
		also: [
			[', inArray } from', ', inArray, not } from'],
			[
				'import { currentPointIds, expiredSlots }',
				'import { currentPointIds, expiredSlots, forecastCutoff }'
			]
		],
		check: slot,
		expect: /lost hours|hours of yesterday, not 24/
	},
	{
		name: 'the page reads the dashboard in several statements',
		file: dashboard,
		find: '\treturn db.transaction((tx) => {',
		replace: '\treturn [db].map((tx) => {',
		also: [['\t\treturn dashboard;\n\t});\n}', '\t\treturn dashboard;\n\t})[0];\n}']],
		check: readerWriter,
		expect: /which no committed state gives/
	},
	{
		name: '/health reads the Data Time apart from the rest',
		file: healthRoute,
		find: '\t\tloadDashboard(locals.db, locals.now, locals.forecastDays),\n',
		replace:
			'\t\t{\n\t\t\tdataTime: loadDashboard(locals.db, locals.now, locals.forecastDays).dataTime,\n\t\t\tmissingProvinces: loadDashboard(locals.db, locals.now, locals.forecastDays).missingProvinces,\n\t\t\tfetchFailedBanner: false\n\t\t},\n',
		check: readerWriter,
		expect:
			/\/health (answers \d+ .*which no committed state gives|reads in more than one transaction)/
	},
	{
		name: 'the trend ends today instead of yesterday',
		file: dashboard,
		find: 'addDays(today, i - TREND_DAYS)',
		replace: 'addDays(today, i - TREND_DAYS + 1)',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"date"/
	},
	{
		name: 'a trend day with 10 Provinces without a reading has no point',
		file: dashboard,
		find: 'missing > MAX_MISSING_PROVINCES ? null',
		replace: 'missing >= MAX_MISSING_PROVINCES ? null',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a trend day with 11 Provinces without a reading keeps its point',
		file: dashboard,
		find: 'missing > MAX_MISSING_PROVINCES ? null',
		replace: 'missing > MAX_MISSING_PROVINCES + 1 ? null',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"nationalHeatIndex"/
	},
	{
		name: 'the dangerous-Province lists keep Province order instead of hottest first',
		file: dashboard,
		find: '.sort((a, b) => b.provinceHeatIndex - a.provinceHeatIndex)',
		replace: '',
		check: data,
		expect: /AssertionError: .*now[\s\S]*provinceHeatIndex/
	},
	{
		name: 'a Province at อันตรายมาก is listed at อันตราย too',
		file: dashboard,
		find: 'reading?.riskLevel === level',
		replace:
			"(reading?.riskLevel === level || (level === 'danger' && reading?.riskLevel === 'extreme-danger'))",
		check: data,
		expect: /AssertionError: .*now[\s\S]*provinceHeatIndex/
	},
	{
		name: '/health calls a Data Time of exactly 3 h stale',
		file: health,
		find: 'now.getTime() - dataTime.getTime() > MAX_DATA_AGE_MS',
		replace: 'now.getTime() - dataTime.getTime() >= MAX_DATA_AGE_MS',
		check: data,
		expect: /^\s*\+\s+"stale",/m
	},
	{
		name: '/health accepts a Data Time 1 ms over 3 h old',
		file: health,
		find: 'MAX_DATA_AGE_MS = 3 * 60 * 60 * 1000',
		replace: 'MAX_DATA_AGE_MS = 3 * 60 * 60 * 1000 + 1',
		check: data,
		expect: /^\s*-\s+"stale",/m
	},
	{
		name: '/health calls a missing Data Time stale',
		file: health,
		find: "problems.push('no-data-time')",
		replace: "problems.push('stale')",
		check: data,
		expect: /^\s*-\s+"no-data-time",\n\s*\+\s+"stale",/m
	},
	{
		name: '/health swaps the two causes of the Data Time',
		file: health,
		find: "problems.push('no-data-time')",
		replace: "problems.push('stale')",
		also: [
			[
				"> MAX_DATA_AGE_MS) problems.push('stale')",
				"> MAX_DATA_AGE_MS) problems.push('no-data-time')"
			]
		],
		check: healthTest,
		expect:
			/names every cause that holds once every Point has expired[\s\S]*-\s+"stale",\n\s*\+\s+"no-data-time",/
	},
	{
		name: '/health hides the cause of the Data Time behind no-forecast',
		file: health,
		find: "\tif (dataTime === null) problems.push('no-data-time');",
		replace: "\telse if (dataTime === null) problems.push('no-data-time');",
		check: data,
		expect: /"no-forecast",\n\s*-\s+"(stale|no-data-time)",/
	},
	{
		name: '/health hides missing Provinces behind another cause',
		file: health,
		find: '\tif (missingProvinces > MAX_MISSING_PROVINCES)',
		replace: '\tif (!problems.length && missingProvinces > MAX_MISSING_PROVINCES)',
		check: data,
		expect: /^\s*-\s+"missing-provinces",/m
	},
	{
		name: 'the Dashboard Image matches the latest Fetch Run on its id alone',
		file: dashboardImage,
		find: '\t\tmeta.scheduledSlot.getTime() !== latestRun.scheduledSlot.getTime() ||\n',
		replace: '',
		check: dashboardImageTest,
		expect: /is not ready while it shows the run of that id in another slot/
	},
	{
		name: '/health fails with exactly 10 Provinces missing',
		file: health,
		find: 'missingProvinces > MAX_MISSING_PROVINCES',
		replace: 'missingProvinces >= MAX_MISSING_PROVINCES',
		check: data,
		expect: /"missing-provinces"/
	},
	...hourlyMutants
];

const covered = [...new Set(mutants.map((m) => m.file))];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...covered], {
	encoding: 'utf8'
});
if (dirty.trim()) {
	console.error(`commit or drop the changes to the covered files first:\n${dirty}`);
	process.exit(2);
}

// The check runs as a child process the script awaits, so the event loop stays free and the
// SIGINT and SIGTERM handlers below can restore the file while a check runs.
function vitest(file, test) {
	return new Promise((resolve) => {
		const only = test ? ['-t', test] : [];
		const child = spawn('pnpm', ['vitest', '--run', '--silent=true', file, ...only], {
			env: { ...process.env, TZ: 'UTC' }
		});
		running = child;
		let stdout = '';
		let stderr = '';
		child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
		child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
		child.on('close', (status) => {
			running = null;
			resolve({ status, stdout, stderr });
		});
	});
}

let current = null;
let running = null;
const restore = () => {
	if (current) writeFileSync(current.file, current.original);
	current = null;
};
for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => {
		running?.kill('SIGTERM');
		restore();
		process.exit(130);
	});
}

const only = process.argv[2];
let bad = 0;
for (const mutant of mutants.filter((m) => !only || m.name.includes(only))) {
	const original = readFileSync(mutant.file, 'utf8');
	const edits = [[mutant.find, mutant.replace], ...(mutant.also ?? [])];
	if (edits.some(([find]) => !original.includes(find))) {
		console.log(`MISSING   ${mutant.name}`);
		bad++;
		continue;
	}
	current = { file: mutant.file, original };
	writeFileSync(
		mutant.file,
		edits.reduce((text, [find, replace]) => text.replace(find, replace), original)
	);
	const run = await vitest(mutant.check, mutant.test);
	restore();
	const output = `${run.stdout}\n${run.stderr}`;
	const verdict =
		run.status === 0
			? 'SURVIVED'
			: mutant.expect.test(output)
				? 'KILLED'
				: /Test Files .*failed/.test(output)
					? 'WRONG'
					: 'ERROR';
	if (verdict !== 'KILLED') bad++;
	console.log(`${verdict.padEnd(9)} ${mutant.name}`);
}

const left = execFileSync('git', ['status', '--porcelain', '--', ...covered], { encoding: 'utf8' });
if (left.trim()) {
	console.error(`a covered file still differs from HEAD:\n${left}`);
	process.exit(1);
}
process.exit(bad ? 1 : 0);
