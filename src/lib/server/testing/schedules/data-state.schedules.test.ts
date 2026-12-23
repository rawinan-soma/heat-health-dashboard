import { isDeepStrictEqual } from 'node:util';
import { DAY, HOUR, MINUTE, SECOND } from './units.ts';
import { describe, expect, it } from 'vitest';
import { points, provinces } from '../../../reference/index.ts';
import { loadDashboard, type Dashboard } from '../../dashboard.ts';
import type { Db } from '../../db/client.ts';
import { healthOf } from '../../health.ts';
import {
	expectedDashboard,
	FORECAST_DAYS,
	expectedHealth,
	freshDb,
	usualHours,
	writeHistory,
	writeSlots,
	writeWeatherApi,
	type HistorySeed,
	type HoursHeld,
	type SlotSeed
} from './data-state.ts';

// Three hourly slots around 2026-04-14 in Asia/Bangkok: 18:00 the day before, 06:00 and 18:00.
const slots = [
	Date.parse('2026-04-13T11:00:00Z'),
	Date.parse('2026-04-13T23:00:00Z'),
	Date.parse('2026-04-14T11:00:00Z')
];
const midnight = Date.parse('2026-04-14T17:00:00Z');

const provinceIndex = new Map(
	provinces.map((province, index) => [province.point.dist_code, index] as const)
);
const provinceOf = (pointIndex: number) => provinceIndex.get(points[pointIndex].dist_code)!;

/** Provinces whose Point has rows for a day that does not count: it lacks one hour (#63). */
const lackedHour = new Map([
	[1, 10],
	[2, 18],
	[3, 13]
]);
const shortDay: HoursHeld = (i, day) =>
	usualHours(i, day).filter((hour) => hour !== lackedHour.get(provinceOf(i)));

/** The hours of a past day on which the first `missing` Provinces have no reading. */
const hoursLacking = (missing: number) => (i: number) =>
	provinceOf(i) < missing && !lackedHour.has(provinceOf(i)) ? [] : shortDay(i, 0);

/**
 * Past days in every state, around the trend windows of 2026-04-14 (04-09 to 04-13) and 04-15
 * (04-10 to 04-14): 04-10 has none, 04-11 lacks 11 Provinces (no point) and 04-12 lacks 10 (a
 * point), in each three of them only by one hour. 04-13 and 04-14 hold what the slots' fetches left.
 */
const history: HistorySeed[] = [
	{ date: '2026-04-08' },
	{ date: '2026-04-09' },
	{ date: '2026-04-11', hours: hoursLacking(11) },
	{ date: '2026-04-12', hours: hoursLacking(10) }
];

/** What the attempts of a slot brought. */
type Variant = {
	name: string;
	fetchedAt: (slot: number) => (index: number) => number | null;
	hours?: HoursHeld;
	/** When the slot fetched the old khet; it did not unless given. */
	oldKhetAt?: (slot: number) => number;
	/** When the slot's WeatherAPI attempt fetched each Point; it made no attempt unless given (#87). */
	weatherApiAt?: (slot: number) => (index: number) => number | null;
};

const beforeThePoints = (slot: number) => slot + 2 * SECOND;

/** WeatherAPI's values expire before those TMD brought in the same slot. */
const beforeAnyPoint = (slot: number) => () => slot + 3 * SECOND;

const variants: Variant[] = [
	{
		name: 'all 77 Points',
		fetchedAt: (slot) => () => slot + 7 * SECOND,
		oldKhetAt: beforeThePoints,
		weatherApiAt: beforeAnyPoint
	},
	// 67 Points, the 10 that failed being in other Provinces than the three with short days.
	{
		name: '67 Points, 7 of them in a second attempt, and three short days',
		fetchedAt: (slot) => (i) =>
			provinceOf(i) < 4 || provinceOf(i) >= 14
				? slot + (provinceOf(i) >= 70 ? 5 * MINUTE : 7 * SECOND)
				: null,
		hours: shortDay,
		// 5 Points failed at WeatherAPI, and its values expire after TMD's.
		weatherApiAt: (slot) => (i) => (provinceOf(i) < 5 ? null : slot + 20 * MINUTE)
	},
	{
		name: '66 Points, 7 of them in a second attempt, and three short days',
		fetchedAt: (slot) => (i) =>
			provinceOf(i) < 4 || provinceOf(i) >= 15
				? slot + (provinceOf(i) >= 70 ? 5 * MINUTE : 7 * SECOND)
				: null,
		hours: shortDay
	},
	{
		name: 'all 77 Points in two attempts, from 18:00 to 07:00 two days on',
		fetchedAt: (slot) => (i) => slot + 7 * SECOND + (i % 2 ? 30 * MINUTE : 0),
		hours: (i, day) => [[18, 19, 20], usualHours(i, day), [6, 7]][day]
	},
	// 13:00 missing between two held hours, so no day counts, not even as a Partial Day (#82).
	{
		name: 'all 77 Points without one day that counts',
		fetchedAt: (slot) => () => slot + 7 * SECOND,
		hours: () => [12, 14],
		weatherApiAt: beforeAnyPoint
	}
];

/** No Point, but a khet that is no longer one. */
const oldKhetOnly: Variant = {
	name: 'only an old khet, and all 77 Points from WeatherAPI',
	fetchedAt: () => () => null,
	oldKhetAt: (slot) => slot + 7 * SECOND,
	weatherApiAt: beforeAnyPoint
};

/** A database state: for each slot, no Fetch Run, one of the variants or an old khet only. */
type State = (Variant | null)[];

function* states(from = variants): Generator<State> {
	const options = [null, ...from, oldKhetOnly];
	for (const a of options) for (const b of options) for (const c of options) yield [a, b, c];
}

/**
 * Each slot's hours differ in humidity. The first slot's are 8 °C cooler, so their Provinces reach
 * normal and none reaches อันตราย or อันตรายมาก, while the others reach both (#21).
 */
const seedOf = (variant: Variant, k: number): SlotSeed => ({
	slot: slots[k],
	fetchedAt: variant.fetchedAt(slots[k]),
	hours: variant.hours,
	oldKhetAt: variant.oldKhetAt?.(slots[k]) ?? null,
	weatherApiAt: variant.weatherApiAt?.(slots[k]),
	humidity: 40 + 10 * k,
	tempShiftC: k === 0 ? -8 : 0
});

const seeds = (state: State): SlotSeed[] =>
	state.flatMap((variant, k) => (variant ? [seedOf(variant, k)] : []));

const label = (state: State) =>
	state.map((v, i) => `${new Date(slots[i]).toISOString()}: ${v?.name ?? 'no run'}`).join('; ');

/** When the attempts that `fetchedAt` describes fetched Points, each instant once. */
const timesOf = (fetchedAt: SlotSeed['fetchedAt'] = () => null) => [
	...new Set(points.map((_, i) => fetchedAt(i)).filter((t) => t !== null))
];
const weatherApiTimes = (seed: SlotSeed) => timesOf(seed.weatherApiAt);
/** When the slot's attempts fetched Points at either provider. */
const fetchTimes = (seed: SlotSeed) => [...timesOf(seed.fetchedAt), ...weatherApiTimes(seed)];

const newestFetch = (state: State) => Math.max(0, ...seeds(state).flatMap(fetchTimes));

/** The instants where a rule changes its answer, for the runs in `state`, and a step on each side. */
function instants(state: State): number[] {
	const newest = Math.max(slots[2] - HOUR, newestFetch(state));
	const edges = seeds(state).flatMap((seed) => [
		seed.slot + 3 * HOUR,
		seed.slot + 3 * HOUR + 1,
		...fetchTimes(seed).flatMap((t) => [t + DAY, t + DAY + 1])
	]);
	return [...new Set([...edges, midnight - 1, midnight, newest, newest + 12 * HOUR])]
		.filter((t) => t >= newest)
		.sort((a, b) => a - b);
}

/** Checks the page and /health at `now` and returns what the page must show. */
function checkAt(
	db: Db,
	now: number,
	context: string,
	expected = expectedDashboard(db, now)
): Dashboard {
	const shown = loadDashboard(db, () => new Date(now), FORECAST_DAYS);
	const where = `${context}, now ${new Date(now).toISOString()}`;
	// vitest's deep equality is slow over thousands of checks, so it only runs to print a mismatch.
	if (!isDeepStrictEqual(shown, expected)) expect(shown, where).toEqual(expected);
	const health = healthOf(shown, new Date(now));
	const expectedH = expectedHealth(expected, now);
	if (!isDeepStrictEqual(health, expectedH)) expect(health, where).toEqual(expectedH);
	return expected;
}

/** The situations the checks must reach, or a rule could break unseen. */
const situations: Record<string, (shown: Dashboard, state: State, now: number) => boolean> = {
	'today has a value and a later day has none': ({ national, forecast }) =>
		national.reading !== null && forecast.some((day) => day.reading === null),
	'a later day is a Partial Day': ({ forecast }) =>
		forecast.some((day) => day.reading?.coveredUntil !== undefined),
	'some Points have expired and others show a value': ({ firstExpiry }, state, now) =>
		firstExpiry !== null && seeds(state).some((s) => fetchTimes(s).some((t) => t + DAY < now)),
	'Points are unexpired and no Province has a value': ({ fetchFailedBanner, firstExpiry }) =>
		!fetchFailedBanner && firstExpiry === null,
	'Points are unexpired and there is no Data Time': ({ fetchFailedBanner, dataTime }) =>
		!fetchFailedBanner && dataTime === null,
	'the Data Time is older than the latest run': ({ dataTime, latestRun }) =>
		dataTime !== null && dataTime < latestRun!.scheduledSlot,
	'the banner shows over a Data Time and a chart': ({ fetchFailedBanner, dataTime, trend }) =>
		fetchFailedBanner && dataTime !== null && trend[4].reading !== null,
	'the banner shows and the day after tomorrow has a value': ({ fetchFailedBanner, forecast }) =>
		fetchFailedBanner && forecast[1].reading !== null,
	'TMD holds the whole day after tomorrow, which has no value': ({ today, forecast }, state) =>
		today === '2026-04-14' && state[2] === variants[2] && forecast[1].reading === null,
	'the first value to expire is from WeatherAPI': ({ firstExpiry }, state) =>
		seeds(state).some((s) => weatherApiTimes(s).some((t) => t + DAY === firstExpiry?.getTime())),
	'the banner shows though an old khet has an unexpired forecast': (
		{ fetchFailedBanner },
		state,
		now
	) => fetchFailedBanner && state.some((v, k) => v === oldKhetOnly && slots[k] + DAY > now),
	'some Regions have a value and one has none': ({ regions }) =>
		regions.some(({ reading }) => reading) && regions.some(({ reading }) => !reading),
	'a Region has a value without all of its Provinces': ({ regions, missingProvinces }) =>
		missingProvinces > 0 && regions.every(({ reading }) => reading),
	...Object.fromEntries(
		[
			['stale'],
			['missing-provinces'],
			['no-data-time', 'missing-provinces'],
			['stale', 'missing-provinces'],
			['no-forecast', 'no-data-time', 'missing-provinces'],
			['no-forecast', 'stale', 'missing-provinces']
		].map((causes) => [
			`/health names ${causes.join(', ')} and no other cause`,
			(shown: Dashboard, _state: State, now: number) =>
				isDeepStrictEqual(expectedHealth(shown, now).body.problems, causes)
		])
	),
	...Object.fromEntries(
		['extreme-danger', 'danger', 'warning', 'watch', null].map((level) => [
			`a Province is ${level ?? 'normal'}`,
			({ provinces: shown }: Dashboard) => shown.some((p) => p.reading?.riskLevel === level)
		])
	),
	...Object.fromEntries(
		(['extreme-danger', 'danger'] as const).map((level) => [
			`Provinces have values and none is ${level}`,
			({ firstExpiry, levelCounts, missingProvinces }: Dashboard) =>
				firstExpiry !== null && missingProvinces < 77 && levelCounts[level] === 0
		])
	)
};

describe('what the page and /health show', () => {
	it('follows the rules in every data state, at every instant a rule turns', () => {
		let checks = 0;
		const reached = new Map(Object.keys(situations).map((name) => [name, 0]));
		for (const state of states()) {
			const db = freshDb();
			writeHistory(db, history);
			writeSlots(db, seeds(state));
			// One connection for the whole timeline, so the cache carries over from one instant to the next.
			for (const now of instants(state)) {
				const shown = checkAt(db, now, label(state));
				for (const [name, holds] of Object.entries(situations)) {
					if (holds(shown, state, now)) reached.set(name, reached.get(name)! + 1);
				}
				checks++;
			}
			db.$client.close();
		}
		console.info(`${checks} checks: ${JSON.stringify(Object.fromEntries(reached), null, 1)}`);
		expect(checks).toBeGreaterThan(1000);
		for (const [name, count] of reached) {
			expect(count, `a check where ${name}`).toBeGreaterThan(0);
		}
	}, 300_000);

	it('follows the rules when an attempt finishes between two requests', () => {
		let checks = 0;
		// The first test covers every variant; here a whole, a partial and a late slot are enough.
		for (const before of states([variants[0], variants[2], variants[3]])) {
			const newestBefore = newestFetch(before);
			const seeded = freshDb();
			writeHistory(seeded, history);
			writeSlots(seeded, seeds(before));
			const image = seeded.$client.serialize();
			seeded.$client.close();
			// The attempt writes the same rows at whichever instant it falls, so the rules answer once
			// for each state and instant.
			const answers = new Map<string, Dashboard>();
			for (const { growth, seed, write } of growths(before)) {
				const finishedAt = Math.max(...fetchTimes(seed), seed.slot);
				const times = [...new Set([...instants(before), finishedAt, ...afterGrowth(seed)])].sort(
					(a, b) => a - b
				);
				for (let i = 0; i < times.length; i++) {
					if (times[i] < finishedAt) continue;
					const db = freshDb(image);
					const context = `${label(before)}, then ${growth}`;
					times.forEach((now, k) => {
						if (k === i) write(db);
						if (k >= i - 1 && k <= i + 1 && now >= newestBefore) {
							const state = k < i ? label(before) : context;
							const key = `${state} at ${now}`;
							const expected = answers.get(key) ?? expectedDashboard(db, now);
							answers.set(key, expected);
							checkAt(db, now, state, expected);
							checks++;
						}
					});
					db.$client.close();
				}
			}
		}
		console.info(`${checks} checks across attempts that finish between requests`);
		expect(checks).toBeGreaterThan(1000);
	}, 300_000);
});

type Growth = { growth: string; seed: SlotSeed; write: (db: Db) => void };

/**
 * The attempts that can finish next: the first of a later slot or a retry of the latest slot at TMD,
 * or one at WeatherAPI, where no Fetch Run of TMD changes (#87).
 */
function* growths(state: State): Generator<Growth> {
	const tmd = (growth: string, seed: SlotSeed): Growth => ({
		growth,
		seed,
		write: (db) => writeSlots(db, [seed])
	});
	const latest = state.findLastIndex((variant) => variant !== null);
	for (let k = latest + 1; k < slots.length; k++) {
		for (const variant of [variants[0], variants[2]]) {
			const growth = `the slot of ${new Date(slots[k]).toISOString()} gets ${variant.name}`;
			yield tmd(growth, { ...seedOf(variant, k), weatherApiAt: undefined });
		}
	}
	// WeatherAPI's rows share nothing with what TMD's earlier slots left, so one slot or none is enough.
	if (state.filter((variant) => variant !== null).length <= 1) yield weatherApiGrowth(slots[2]);
	if (latest < 0) return;
	const seed = seedOf(state[latest]!, latest);
	const retry = { ...seed, hours: undefined, oldKhetAt: null, weatherApiAt: undefined };
	const at = slots[latest] + 40 * MINUTE;
	const lacked = points.filter((_, i) => seed.fetchedAt(i) === null).length;
	if (lacked > 0) {
		yield tmd(`a retry fetches the ${lacked} Points its slot lacks`, {
			...retry,
			fetchedAt: (i) => (seed.fetchedAt(i) === null ? at : null)
		});
		yield tmd('a retry fetches nothing', { ...retry, fetchedAt: () => null });
	}
}

function weatherApiGrowth(slot: number): Growth {
	const at = () => slot + 40 * MINUTE;
	const attempt = { slot, humidity: 65, oldKhetAt: null };
	return {
		growth: 'WeatherAPI answers for all 77 Points',
		seed: { ...attempt, fetchedAt: () => null, weatherApiAt: at },
		write: (db) => writeWeatherApi(db, { ...attempt, fetchedAt: at })
	};
}

/** The instants at which what `seed` brought turns a rule. */
const afterGrowth = (seed: SlotSeed) => [
	...fetchTimes(seed).flatMap((t) => [t + DAY, t + DAY + 1]),
	seed.slot + 3 * HOUR,
	seed.slot + 3 * HOUR + 1
];
