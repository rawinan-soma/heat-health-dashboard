import { isDeepStrictEqual } from 'node:util';
import { HOUR, MINUTE, SECOND } from './units.ts';
import { describe, expect, it } from 'vitest';
import { points, provinces } from '../../../reference/index.ts';
import { loadDashboard } from '../../dashboard.ts';
import type { Db } from '../../db/client.ts';
import { healthOf } from '../../health.ts';
import {
	expectedDashboard,
	FORECAST_DAYS,
	expectedHealth,
	freshDb,
	writeHistory,
	writeSets,
	type HistorySeed,
	type SetSeed
} from './data-state.ts';

// The slots around 2026-04-14 in Asia/Bangkok: 18:00 the day before, 06:00 and 18:00.
const slots = [
	Date.parse('2026-04-13T11:00:00Z'),
	Date.parse('2026-04-13T23:00:00Z'),
	Date.parse('2026-04-14T11:00:00Z')
];
const midnight = Date.parse('2026-04-14T17:00:00Z');

/**
 * History in every state, around the trend windows of 2026-04-14 (04-09 to 04-13) and 04-15
 * (04-10 to 04-14): 04-10 has none, 04-11 lacks 11 Provinces (no point), 04-12 lacks 10 (a
 * point), and 04-13 and 04-14 have none
 * until an attempt appends them, though the sets hold forecast rows for those days.
 */
const history: HistorySeed[] = [
	{ date: '2026-04-08' },
	{ date: '2026-04-09' },
	{ date: '2026-04-11', lacks: (i) => firstEleven.has(points[i].dist_code) },
	{ date: '2026-04-12', lacks: (i) => firstTen.has(points[i].dist_code) }
];

const firstTen = new Set(provinces.slice(0, 10).flatMap((p) => p.points.map((pt) => pt.dist_code)));
const firstEleven = new Set(
	provinces.slice(0, 11).flatMap((p) => p.points.map((pt) => pt.dist_code))
);

type Variant = { name: string; fetchedAt: (slot: number) => (index: number) => number | null };
const variants: Variant[] = [
	{ name: 'complete', fetchedAt: (slot) => () => slot + 7 * SECOND },
	{
		name: '10 Provinces missing',
		fetchedAt: (slot) => (i) => (firstTen.has(points[i].dist_code) ? null : slot + 7 * SECOND)
	},
	{
		name: '11 Provinces missing',
		fetchedAt: (slot) => (i) => (firstEleven.has(points[i].dist_code) ? null : slot + 7 * SECOND)
	},
	{
		name: 'completed by a retry 30 min later',
		fetchedAt: (slot) => (i) => slot + 7 * SECOND + (i % 2 ? 30 * MINUTE : 0)
	}
];

/** A database state: for each slot, no set or one of the variants. */
type State = (Variant | null)[];

function* states(): Generator<State> {
	const options = [null, ...variants];
	for (const a of options) for (const b of options) for (const c of options) yield [a, b, c];
}

const seeds = (state: State): SetSeed[] =>
	state.flatMap((variant, i) =>
		variant ? [{ slot: slots[i], fetchedAt: variant.fetchedAt(slots[i]), ...setProfile(i) }] : []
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
	const all = seeds(state).map((seed) =>
		points.map((_, i) => seed.fetchedAt(i)).filter((t) => t !== null)
	);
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
 * Checks the page and /health at `now`. Returns `late` when they show the known finding, a set
 * shown up to 999 ms past its expiry because the read model compares whole seconds, and
 * `laterDayMissing` when the set on show has today but lacks a forecast day, and the Risk Levels
 * today's Provinces reach and the listed levels left empty while Provinces have a reading.
 */
function checkAt(
	db: Db,
	now: number,
	context: string
): {
	late: boolean;
	laterDayMissing: boolean;
	trendDayFromForecastOnly: boolean;
	levels: string[];
	emptyLists: string[];
} {
	const shown = loadDashboard(db, () => new Date(now), FORECAST_DAYS);
	const where = `${context}, now ${new Date(now).toISOString()}`;
	const exact = expectedDashboard(db, now);
	const late =
		!isDeepStrictEqual(shown, exact) && isDeepStrictEqual(shown, expectedDashboard(db, now, 999));
	const expected = late ? expectedDashboard(db, now, 999) : exact;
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
	return { late, laterDayMissing, trendDayFromForecastOnly, levels, emptyLists };
}

describe('what the page and /health show', () => {
	it('follows the rules in every data state, at every instant a rule turns', () => {
		let checks = 0;
		let late = 0;
		let laterDayMissing = 0;
		let forecastOnly = 0;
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
				if (seen.late) late++;
				if (seen.laterDayMissing) laterDayMissing++;
				if (seen.trendDayFromForecastOnly) forecastOnly++;
				tally(levelChecks, seen.levels);
				tally(emptyListChecks, seen.emptyLists);
				checks++;
			}
			db.$client.close();
		}
		// `late` counts the instants of the known finding below, which this test lets pass.
		console.info(
			`${checks} checks over 125 data states, ${late} show a set past its expiry, ${laterDayMissing} lack a later forecast day, ${forecastOnly} have a trend day with forecast rows and no history`
		);
		expect(checks).toBeGreaterThan(1000);
		expect(laterDayMissing, 'a state where the set on show lacks a later day').toBeGreaterThan(0);
		expect(forecastOnly, 'a trend day with forecast rows but no history').toBeGreaterThan(0);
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
	}, 120_000);

	// Known finding, not fixed here: setFetchedSince compares whole seconds, so a set stays on the
	// page and in /health up to 999 ms after forecastExpiry. The test above lets those instants
	// pass (checkAt's grace). When this test fails, the finding is fixed: remove the grace from
	// checkAt and turn this test into one that the set is gone at expiry + 1 ms.
	it('shows a set up to 999 ms past its expiry (known finding)', () => {
		const db = freshDb();
		const fetchedAt = slots[2] + 7 * SECOND;
		writeSets(db, [{ slot: slots[2], fetchedAt: () => fetchedAt, humidity: 60 }]);
		const expiry = fetchedAt + 24 * HOUR;
		const shownAfter = [1, 500, 999].filter(
			(ms) => loadDashboard(db, () => new Date(expiry + ms), FORECAST_DAYS).fetchedAt !== null
		);
		expect(
			shownAfter,
			'the finding is fixed: update this test and checkAt as the comment above says'
		).toEqual([1, 500, 999]);
		expect(loadDashboard(db, () => new Date(expiry + SECOND), FORECAST_DAYS).fetchedAt).toBeNull();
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
							checkAt(db, now, k < i ? label(before) : context);
							checks++;
						}
					});
					db.$client.close();
				}
			}
		}
		console.info(`${checks} checks across attempts that finish between requests`);
		expect(checks).toBeGreaterThan(1000);
	}, 120_000);
});

const RETRY_FILL = 40 * MINUTE;

/** The attempts that can finish next: one for the latest slot or a later one. */
function* growths(state: State, latest: number) {
	for (let k = Math.max(latest, 0); k < slots.length; k++) {
		const current = state[k];
		if (current === null) {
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
				name: `${current.name}, then filled at +40 min`,
				fetchedAt: (slot) => (i) => current.fetchedAt(slot)(i) ?? slot + RETRY_FILL
			};
			const after = state.map((v, i) => (i === k ? filled : v));
			yield {
				after,
				growth: `a retry for ${new Date(slots[k]).toISOString()} fills the missing Provinces`,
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
		...setProfile(k)
	};
}

const newestFetch = (state: State) =>
	Math.max(0, ...seeds(state).flatMap((seed) => points.map((_, i) => seed.fetchedAt(i) ?? 0)));
