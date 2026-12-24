#!/usr/bin/env node
// Breaks the covered code one way at a time, runs the check that guards it, and restores the file.
// Each line must read KILLED: the check failed with the message of the rule that mutant breaks.
// Tests run with --silent, so the paths that known-finding tests print never count as a failure.
// Run from the repository root: node .claude/skills/forecast-lifecycle/scripts/mutants.mjs [words]
// With words, it runs only the mutants whose name contains them.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { hourlyMutants } from './mutants-hourly.mjs';
import { weatherApiMutants } from './mutants-weatherapi.mjs';

const SCHEDULES = 'src/lib/server/testing/schedules';
const data = `${SCHEDULES}/data-state.schedules.test.ts`;
const readerWriter = `${SCHEDULES}/reader-writer.schedules.test.ts`;
const dashboard = 'src/lib/server/dashboard.ts';
const pointDay = 'src/lib/server/point-day.ts';
const bangkokTime = 'src/lib/server/bangkok-time.ts';
const health = 'src/lib/server/health.ts';
const healthRoute = 'src/routes/health/+server.ts';
const dashboardImage = 'src/lib/server/dashboard-image.ts';
const dashboardTest = 'src/lib/server/dashboard.test.ts';
const healthTest = 'src/lib/server/health.test.ts';
const dashboardImageTest = 'src/lib/server/dashboard-image.test.ts';

const HOLDS_UNTIL =
	'const holdsUntil = earliest([...expiries.values(), ...expiriesOf(weatherApi?.values() ?? [])])';

const mutants = [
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
		find: HOLDS_UNTIL,
		replace:
			'const holdsUntil = expiries.size ? new Date(Math.max(...[...expiries.values()].map(Number))) : null',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the cache ignores an unexpired Point without a value expiring',
		file: dashboard,
		find: HOLDS_UNTIL,
		replace: 'const holdsUntil = dashboard.firstExpiry',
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
		find: HOLDS_UNTIL,
		replace: 'const holdsUntil = expiries.size === 77 ? earliest(expiries.values()) : now',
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
		file: pointDay,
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
		find: 'reading: nationalReading(days),',
		replace:
			"reading: nationalReading(source === 'tmd' ? historyOn(shownDates[index + 1]) : days),",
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
		find: '...withTmdValue.map(({ point }) => expiries.get(point.dist_code)!),',
		replace: '...expiries.values(),',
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
		find: 'roundHeatIndex(mean(days, (day) => day.dailyMaxHeatIndex))',
		replace: 'roundHeatIndex(mean(days, (day) => roundHeatIndex(day.dailyMaxHeatIndex)))',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"nationalHeatIndex"/
	},
	{
		name: 'a Province without a reading counts as zero in the national means',
		file: dashboard,
		find: 'const read = withReading(days);\n\tif (read.length === 0) return null;',
		replace:
			'const read = days.map((day) => day ?? { dailyMaxHeatIndex: 0, maxTempC: 0 });\n\tif (days.every((day) => day === null)) return null;',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"nationalHeatIndex"/
	},
	{
		name: 'the temperature card shows the highest Province temperature, not the mean',
		file: dashboard,
		find: 'maxTempC: roundTenth(mean(read, (day) => day.maxTempC))',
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
		name: 'an Outlook day without values shows today instead of no data',
		file: dashboard,
		find: 'reading: nationalReading(days),',
		replace: 'reading: nationalReading(days) ?? nationalReading(todayDays),',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts without its 10:00 hour',
		file: pointDay,
		find: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18])',
		replace: 'new Set([11, 12, 13, 14, 15, 16, 17, 18])',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts without its 18:00 hour',
		file: pointDay,
		find: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18])',
		replace: 'new Set([10, 11, 12, 13, 14, 15, 16, 17])',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts while it lacks one hour of 10:00 to 18:00',
		file: dashboard,
		find: 'if (MIDDAY_HOURS.isSubsetOf(held)) return { coveredUntil: null };',
		replace: 'if (MIDDAY_HOURS.difference(held).size <= 1) return { coveredUntil: null };',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'a day counts with any nine hours',
		file: dashboard,
		find: 'if (MIDDAY_HOURS.isSubsetOf(held)) return { coveredUntil: null };',
		replace: 'if (held.size >= MIDDAY_HOURS.size) return { coveredUntil: null };',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"reading": null/
	},
	{
		name: 'today and the trend count a Partial Day',
		file: dashboard,
		find: 'dayCoverage(held, partialDates.has(date))',
		replace: 'dayCoverage(held, true)',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'a Partial Day may lack an hour before its last',
		file: dashboard,
		find: ' && gapless',
		replace: '',
		check: dashboardTest,
		expect: /FAIL .*an hour missing before its last/
	},
	{
		name: 'a forecast day that lacks a midday hour but runs to 18:00 is a Partial Day',
		file: dashboard,
		find: 'last < LAST_MIDDAY_HOUR && ',
		replace: '',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the national Covered Until is the latest of its Provinces',
		file: dashboard,
		find: 'coveredUntil: Math.min(...coveredUntils)',
		replace: 'coveredUntil: Math.max(...coveredUntils)',
		check: dashboardTest,
		expect: /FAIL .*earliest Covered Until/
	},
	{
		name: 'a day needs an hour outside 10:00 to 18:00 too',
		file: pointDay,
		find: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18])',
		replace: 'new Set([10, 11, 12, 13, 14, 15, 16, 17, 18, 19])',
		check: data,
		expect: /AssertionError: .*now/
	},
	{
		name: 'the Daily Max Heat Index leaves out the hours outside 10:00 to 18:00',
		file: dashboard,
		find: '...highsOf(rows),',
		replace:
			'...highsOf(rows),\ndailyMaxHeatIndex: highsOf(rows.filter((row) => MIDDAY_HOURS.has(hourAt.get(row.timeEpoch)!))).dailyMaxHeatIndex,',
		check: data,
		expect: /AssertionError: .*now[\s\S]*[hH]eatIndex"/
	},
	{
		name: 'the highest temperature leaves out the hours outside 10:00 to 18:00',
		file: dashboard,
		find: '...highsOf(rows),',
		replace:
			'...highsOf(rows),\nmaxTempC: highsOf(rows.filter((row) => MIDDAY_HOURS.has(hourAt.get(row.timeEpoch)!))).maxTempC,',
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
		name: 'the page reads the dashboard in several statements',
		file: dashboard,
		find: '\treturn db.transaction((tx) => {',
		replace: '\treturn [db].map((tx) => {',
		also: [['\t\treturn dashboard;\n\t});\n}', '\t\treturn dashboard;\n\t})[0];\n}']],
		check: readerWriter,
		test: 'a retry completes the first slot',
		expect: /which no committed state gives/
	},
	{
		name: '/health reads the Data Time apart from the rest',
		file: healthRoute,
		find: '\t\tloadDashboard(locals.db, locals.now, locals.forecastDays),\n',
		replace:
			'\t\t{\n\t\t\tdataTime: loadDashboard(locals.db, locals.now, locals.forecastDays).dataTime,\n\t\t\tmissingProvinces: loadDashboard(locals.db, locals.now, locals.forecastDays).missingProvinces,\n\t\t\tfetchFailedBanner: false\n\t\t},\n',
		check: readerWriter,
		test: 'a retry completes the first slot',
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
		name: 'the Province Ranking keeps Province order instead of hottest first',
		file: dashboard,
		find: '.sort((a, b) => b.reading.provinceHeatIndex - a.reading.provinceHeatIndex)',
		replace: '',
		check: data,
		expect: /AssertionError: .*now[\s\S]*provinceHeatIndex/
	},
	{
		name: 'a Province at อันตรายมาก is counted at อันตราย too',
		file: dashboard,
		find: "counts[reading.riskLevel ?? 'normal']++;",
		replace:
			"{ counts[reading.riskLevel ?? 'normal']++; if (reading.riskLevel === 'extreme-danger') counts.danger++; }",
		check: data,
		expect: /AssertionError: .*now[\s\S]*"danger"/
	},
	{
		name: 'the Region Heat Index averages rounded Province Heat Indexes',
		file: dashboard,
		find: 'const regionHeatIndex = meanHeatIndex(read);',
		replace:
			'const regionHeatIndex = roundHeatIndex(mean(read, (day) => roundHeatIndex(day.dailyMaxHeatIndex)));',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"regionHeatIndex"/
	},
	{
		name: 'a Region with less than half of its Provinces keeps its value',
		file: dashboard,
		find: 'read.length * 2 < days.length',
		replace: 'read.length * 2 < days.length - 1',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"regionHeatIndex"/
	},
	{
		name: 'a Region with exactly half of its Provinces has no value',
		file: dashboard,
		find: 'read.length * 2 < days.length',
		replace: 'read.length * 2 <= days.length',
		check: dashboardTest,
		expect: /FAIL .*at least half of its Provinces/
	},
	{
		name: 'the Regions come in another order',
		file: dashboard,
		find: 'regions: regions.map(',
		replace: 'regions: regions.toReversed().map(',
		check: data,
		expect: /AssertionError: .*now[\s\S]*"region"/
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
	...hourlyMutants,
	...weatherApiMutants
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
