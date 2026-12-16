import { isDeepStrictEqual } from 'node:util';
import { HOUR, MINUTE, SECOND } from './units.ts';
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
	oldKhetFetch,
	usualHours,
	writeHistory,
	writeSets,
	type HistorySeed,
	type HoursHeld,
	type SetSeed
} from './data-state.ts';

// The slots around 2026-04-14 in Asia/Bangkok: 18:00 the day before, 06:00 and 18:00.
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

/** True for the Points of the first `missing` Provinces that have no row at all. */
const isAbsent = (pointIndex: number, missing: number) =>
	provinceOf(pointIndex) < missing && !lackedHour.has(provinceOf(pointIndex));

/** The hours of a history day on which the first `missing` Provinces have no reading. */
const hoursLacking = (missing: number) => (i: number) =>
	isAbsent(i, missing) ? [] : shortDay(i, 0);

/**
 * History in every state, around the trend windows of 2026-04-14 (04-09 to 04-13) and 04-15
 * (04-10 to 04-14): 04-10 has none, 04-11 lacks 11 Provinces (no point), 04-12 lacks 10 (a
 * point), in each three of them only by one hour, and 04-13 and 04-14 have none until an attempt
 * appends them, though the sets hold forecast rows for those days.
 */
const history: HistorySeed[] = [
	{ date: '2026-04-08' },
	{ date: '2026-04-09' },
	{ date: '2026-04-11', hours: hoursLacking(11) },
	{ date: '2026-04-12', hours: hoursLacking(10) }
];

type Variant = {
	name: string;
	fetchedAt: (slot: number) => (index: number) => number | null;
	hours?: HoursHeld;
};

/** The first `missing` Provinces have no reading: most have no row, three only a short day. */
const missingProvinces = (missing: number): Variant => ({
	name: `${missing} Provinces missing`,
	fetchedAt: (slot) => (i) => (isAbsent(i, missing) ? null : slot + 7 * SECOND),
	hours: shortDay
});

const variants: Variant[] = [
	{ name: 'complete', fetchedAt: (slot) => () => slot + 7 * SECOND },
	missingProvinces(10),
	missingProvinces(11),
	{
		name: 'completed by a retry 30 min later, its last day ending at 07:00',
		fetchedAt: (slot) => (i) => slot + 7 * SECOND + (i % 2 ? 30 * MINUTE : 0),
		hours: (i, day) => (day === 2 ? [6, 7] : usualHours(i, day))
	}
];

/** A slot whose only rows are those of a khet that is no longer a Point, which writeSets adds. */
const oldKhetOnly: Variant = { name: 'only an old khet', fetchedAt: () => () => null };

/** A database state: for each slot, no set, one of the variants or rows of an old khet only. */
type State = (Variant | null)[];

function* states(): Generator<State> {
	const options = [null, ...variants, oldKhetOnly];
	for (const a of options) for (const b of options) for (const c of options) yield [a, b, c];
}

const seeds = (state: State): SetSeed[] =>
	state.flatMap((variant, i) =>
		variant
			? [
					{
						slot: slots[i],
						fetchedAt: variant.fetchedAt(slots[i]),
						hours: variant.hours,
						...setProfile(i)
					}
				]
			: []
	);

/**
 * Each slot's sets differ in humidity. The first slot's are 8 °C cooler, so their Provinces reach
 * normal and none reaches อันตราย or อันตรายมาก, while the others reach both (#21).
 */
const setProfile = (slotIndex: number) => ({
	humidity: 40 + 10 * slotIndex,
	tempShiftC: slotIndex === 0 ? -8 : 0
});

const label = (state: State) =>
	state.map((v, i) => `${new Date(slots[i]).toISOString()}: ${v?.name ?? 'no set'}`).join('; ');

/** The instants where a rule changes its answer, for the sets in `state`, and a step on each side. */
function instants(state: State): number[] {
	const all = seeds(state).map((seed) => {
		const fetched = points.map((_, i) => seed.fetchedAt(i)).filter((t) => t !== null);
		return fetched.length ? fetched : [oldKhetFetch(seed)];
	});
	const oldest = all.map((times) => Math.min(...times));
	const newest = Math.max(slots[2] - HOUR, ...all.flat());
	const edges = oldest.flatMap((t) => [
		t + 13 * HOUR,
		t + 13 * HOUR + SECOND,
		t + 24 * HOUR,
		t + 24 * HOUR + 1,
		t + 24 * HOUR + 500,
		t + 24 * HOUR + SECOND
	]);
	return [...new Set([...edges, midnight - 1, midnight, newest, newest + 12 * HOUR])]
		.filter((t) => t >= newest)
		.sort((a, b) => a - b);
}

/**
 * Checks the page and /health at `now`. Returns `laterDayMissing` when the set on show has today
 * but lacks a forecast day, and the Risk Levels today's Provinces reach and the listed levels left
 * empty while Provinces have a reading.
 */
function checkAt(
	db: Db,
	now: number,
	context: string,
	expected = expectedDashboard(db, now)
): {
	laterDayMissing: boolean;
	trendDayFromForecastOnly: boolean;
	levels: string[];
	emptyLists: string[];
	shownSlot: number | null;
} {
	const shown = loadDashboard(db, () => new Date(now), FORECAST_DAYS);
	const where = `${context}, now ${new Date(now).toISOString()}`;
	// vitest's deep equality is slow over thousands of checks, so it only runs to print a mismatch.
	if (!isDeepStrictEqual(shown, expected)) expect(shown, where).toEqual(expected);
	const health = healthOf(shown, new Date(now));
	const expectedH = expectedHealth(expected, now);
	if (!isDeepStrictEqual(health, expectedH)) expect(health, where).toEqual(expectedH);
	const laterDayMissing =
		expected.national.reading !== null && expected.forecast.some((day) => day.reading === null);
	const forecastDates = new Set(
		db.$client.prepare('SELECT DISTINCT date_bkk FROM forecast_hour').pluck().all() as string[]
	);
	const trendDayFromForecastOnly = expected.trend.some(
		(day) => day.reading === null && forecastDates.has(day.date)
	);
	const levels = expected.provinces.flatMap((p) =>
		p.reading ? [p.reading.riskLevel ?? 'normal'] : []
	);
	const emptyLists = levels.length
		? Object.entries(expected.dangerousProvinces).flatMap(([level, list]) =>
				list.length ? [] : [level]
			)
		: [];
	const shownSlot = expected.forecastSet?.scheduledSlot.getTime() ?? null;
	return { laterDayMissing, trendDayFromForecastOnly, levels, emptyLists, shownSlot };
}

describe('what the page and /health show', () => {
	it('follows the rules in every data state, at every instant a rule turns', () => {
		let checks = 0;
		let laterDayMissing = 0;
		let forecastOnly = 0;
		let earlierSetShown = 0;
		let bannerOverOldKhet = 0;
		const levelChecks = new Map<string, number>();
		const emptyListChecks = new Map<string, number>();
		const tally = (counts: Map<string, number>, keys: string[]) => {
			for (const key of new Set(keys)) counts.set(key, (counts.get(key) ?? 0) + 1);
		};
		for (const state of states()) {
			const db = freshDb();
			writeSets(db, seeds(state));
			writeHistory(db, history);
			// One connection for the whole timeline, so the cache carries over from one instant to the next.
			for (const now of instants(state)) {
				const seen = checkAt(db, now, label(state));
				if (seen.laterDayMissing) laterDayMissing++;
				if (seen.trendDayFromForecastOnly) forecastOnly++;
				const oldKhetAfter = (shown: number) =>
					state.some((variant, i) => variant === oldKhetOnly && slots[i] > shown);
				if (seen.shownSlot === null) {
					if (oldKhetAfter(0)) bannerOverOldKhet++;
				} else if (oldKhetAfter(seen.shownSlot)) earlierSetShown++;
				tally(levelChecks, seen.levels);
				tally(emptyListChecks, seen.emptyLists);
				checks++;
			}
			db.$client.close();
		}
		console.info(
			`${checks} checks over 216 data states, ${laterDayMissing} lack a later forecast day, ${forecastOnly} have a trend day with forecast rows and no history, ${earlierSetShown} show a set before a slot with only an old khet, ${bannerOverOldKhet} have such a slot and no set`
		);
		expect(checks).toBeGreaterThan(1000);
		expect(laterDayMissing, 'a state where the set on show lacks a later day').toBeGreaterThan(0);
		expect(forecastOnly, 'a trend day with forecast rows but no history').toBeGreaterThan(0);
		expect(earlierSetShown, 'a set shown before a slot with only an old khet').toBeGreaterThan(0);
		expect(bannerOverOldKhet, 'a slot with only an old khet and no set').toBeGreaterThan(0);
		// #21: the Province lists are checked at every Risk Level, and empty while Provinces have a reading.
		console.info(
			`checks reaching each level: ${JSON.stringify(Object.fromEntries(levelChecks))}, with an empty list: ${JSON.stringify(Object.fromEntries(emptyListChecks))}`
		);
		for (const level of ['extreme-danger', 'danger', 'warning', 'watch', 'normal']) {
			expect(levelChecks.get(level), `a check where a Province is ${level}`).toBeGreaterThan(0);
		}
		for (const level of ['extreme-danger', 'danger']) {
			expect(emptyListChecks.get(level), `a check where no Province is ${level}`).toBeGreaterThan(
				0
			);
		}
	}, 300_000);

	it('shows a set at its expiry and no set from 1 ms after it', () => {
		const db = freshDb();
		const fetchedAt = slots[2] + 7 * SECOND;
		writeSets(db, [{ slot: slots[2], fetchedAt: () => fetchedAt, humidity: 60 }]);
		const expiry = fetchedAt + 24 * HOUR;
		const shownAt = [0, 1, 500, 999, SECOND].filter(
			(ms) => loadDashboard(db, () => new Date(expiry + ms), FORECAST_DAYS).fetchedAt !== null
		);
		expect(shownAt, 'the set shows only up to its expiry').toEqual([0]);
		db.$client.close();
	});

	it('follows the rules when an attempt finishes between two requests', () => {
		let checks = 0;
		for (const before of states()) {
			const latest = before.findLastIndex((v) => v !== null);
			const newestBefore = newestFetch(before);
			const seeded = freshDb();
			writeSets(seeded, seeds(before));
			writeHistory(seeded, history);
			const image = seeded.$client.serialize();
			// The attempt writes the same rows at whichever instant it falls, so the rules answer once
			// for each state and instant.
			const answers = new Map<string, Dashboard>();
			seeded.$client.close();
			for (const { after, growth, finishedAt } of growths(before, latest)) {
				const times = instants(after);
				for (let i = 0; i < times.length; i++) {
					if (times[i] < finishedAt) continue;
					const db = freshDb(image);
					const context = `${label(before)}, then ${growth}`;
					times.forEach((now, k) => {
						if (k === i) writeSets(db, [growthSeed(after, before)], finishedAt);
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

const RETRY_FILL = 40 * MINUTE;

/** The attempts that can finish next: one for the latest slot or a later one. */
function* growths(state: State, latest: number) {
	for (let k = Math.max(latest, 0); k < slots.length; k++) {
		const current = state[k];
		if (current === null || current === oldKhetOnly) {
			// The first test covers every variant; here a complete and a partial set are enough.
			for (const variant of [variants[0], variants[2]]) {
				const after = state.map((v, i) => (i === k ? variant : v));
				yield {
					after,
					growth: `an attempt for ${new Date(slots[k]).toISOString()} writes ${variant.name}`,
					finishedAt: lastFetch(variant, slots[k])
				};
			}
		} else if (current !== variants[0] && current.name.includes('missing')) {
			const filled: Variant = {
				...current,
				name: `${current.name}, then filled at +40 min`,
				fetchedAt: (slot) => (i) => current.fetchedAt(slot)(i) ?? slot + RETRY_FILL
			};
			const after = state.map((v, i) => (i === k ? filled : v));
			yield {
				after,
				growth: `a retry for ${new Date(slots[k]).toISOString()} fills the Points the set lacks`,
				finishedAt: slots[k] + RETRY_FILL
			};
		}
	}
}

const lastFetch = (variant: Variant, slot: number) =>
	Math.max(...points.map((_, i) => variant.fetchedAt(slot)(i) ?? 0));

/** The set whose rows `after` holds and `before` lacks. */
function growthSeed(after: State, before: State): SetSeed {
	const k = after.findIndex((v, i) => v !== before[i]);
	const old = before[k]?.fetchedAt(slots[k]);
	const next = after[k]!.fetchedAt(slots[k]);
	return {
		slot: slots[k],
		fetchedAt: (i) => (old?.(i) == null ? next(i) : null),
		hours: after[k]!.hours,
		...setProfile(k)
	};
}

const newestFetch = (state: State) =>
	Math.max(0, ...seeds(state).flatMap((seed) => points.map((_, i) => seed.fetchedAt(i) ?? 0)));
