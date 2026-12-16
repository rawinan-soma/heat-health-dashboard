import {
	heatIndexC,
	type DangerousRiskLevel,
	type RiskLevel,
	type RoundedHeatIndex
} from '../../../heat-index.ts';
import { points, provinces } from '../../../reference/index.ts';
import type { Dashboard } from '../../dashboard.ts';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { openDb, type Db } from '../../db/client.ts';
import * as schema from '../../db/schema.ts';
import { OLD_KHET } from '../old-khet.ts';
import { DAY, HOUR, SECOND } from './units.ts';
import type { Health } from '../../health.ts';

/**
 * The rules of #14, #18, #19, #20, #21, #62 and #63 for what the page and /health show, written from
 * the tickets and not from dashboard.ts: they read the rows straight from SQLite and share no code
 * with the read model except the Heat Index formula, the reference data and the types. The rounding
 * and the Risk Level bands are written again here from GLOSSARY.md.
 */

/** Half up to one decimal place. toPrecision drops binary noise such as 32.95 * 10 = 329.4999…. */
const round1 = (value: number) => Math.round(Number((value * 10).toPrecision(12))) / 10;
const rounded = (heatIndex: number) => round1(heatIndex) as RoundedHeatIndex;

/** The Department of Health bands on a rounded Heat Index; below 27.0 there is no Risk Level. */
function level(heatIndex: number): RiskLevel | null {
	if (heatIndex >= 52) return 'extreme-danger';
	if (heatIndex >= 42) return 'danger';
	if (heatIndex >= 33) return 'warning';
	if (heatIndex >= 27) return 'watch';
	return null;
}

const TTL = DAY;

/** The forecast days after today that every check asks the read model for. */
export const FORECAST_DAYS = 2;

/** An hour as both tables store it. */
type HourRow = {
	point_id: string;
	time_epoch: number;
	date_bkk: string;
	temp_c: number;
	humidity: number;
};

const pointIds = new Set(points.map((point) => point.dist_code));

/**
 * Each slot's oldest fetch in epoch seconds: `set` over the rows of Points, null when it has none,
 * and `any` over every row.
 */
function oldestFetches(db: Db) {
	const fetches = db.$client
		.prepare(
			'SELECT scheduled_slot, point_id, min(fetched_at) AS fetched FROM forecast_hour GROUP BY scheduled_slot, point_id'
		)
		.all() as { scheduled_slot: number; point_id: string; fetched: number }[];
	return Array.from(
		Map.groupBy(fetches, (f) => f.scheduled_slot),
		([slot, all]) => {
			const ofPoints = all.filter((f) => pointIds.has(f.point_id));
			return {
				slot,
				set: ofPoints.length ? Math.min(...ofPoints.map((f) => f.fetched)) : null,
				any: Math.min(...all.map((f) => f.fetched))
			};
		}
	);
}

let migrated: Buffer | undefined;

/**
 * An in-memory database with the app's migrations applied, copied from one migrated template, or
 * a copy of `from` (a serialized database).
 */
export function freshDb(from?: Buffer): Db {
	if (!migrated) {
		const template = openDb(':memory:');
		migrated = template.$client.serialize();
		template.$client.close();
	}
	return drizzle(new Database(from ?? migrated), { schema });
}

/** The Asia/Bangkok day of an instant. Thailand keeps UTC+7 all year. */
export const bangkokDay = (ms: number) => new Date(ms + 7 * HOUR).toISOString().slice(0, 10);

/** What the page must show at `now` for the rows in `db`. */
export function expectedDashboard(db: Db, now: number): Dashboard {
	// A Forecast Set is one Scheduled Slot's rows of Points. It is as old as its oldest fetch and may
	// be shown until that fetch is exactly 24 hours old. A slot with rows of other khet only has none.
	const showable = oldestFetches(db).flatMap(({ slot, set }) =>
		set !== null && now <= set * 1000 + TTL ? [[slot, set]] : []
	);
	const shown = showable.sort(([a], [b]) => b - a)[0];
	const today = bangkokDay(now);

	const columns = 'point_id, time_epoch, date_bkk, temp_c, humidity';
	const setRows = db.$client
		.prepare(`SELECT ${columns} FROM forecast_hour WHERE scheduled_slot = ?`)
		.all(shown?.[0] ?? null) as HourRow[];
	const history = db.$client.prepare(`SELECT ${columns} FROM history_hour`).all() as HourRow[];
	const todayPerProvince = dayPerProvince(setRows, today);
	const provincesToday = provinces.map((province, i) => {
		const day = todayPerProvince[i];
		if (!day) return { provCode: province.prov_code, name: province.prov_th, reading: null };
		const provinceHeatIndex = rounded(day.hi);
		return {
			provCode: province.prov_code,
			name: province.prov_th,
			reading: {
				provinceHeatIndex,
				riskLevel: level(provinceHeatIndex),
				maxTempC: day.temp
			}
		};
	});
	return {
		today,
		fetchedAt: shown ? new Date(shown[1] * 1000) : null,
		forecastSet: shown
			? {
					scheduledSlot: new Date(shown[0] * 1000),
					fetchedAt: new Date(shown[1] * 1000),
					expiresAt: new Date(shown[1] * 1000 + TTL)
				}
			: null,
		latestFinishedRunId: lastToFinish(db),
		provinces: provincesToday,
		// #21: the Provinces at each of the two highest levels, the highest Province Heat Index
		// first and, at the same value, the lower province code first.
		dangerousProvinces: {
			'extreme-danger': listed(provincesToday, 'extreme-danger'),
			danger: listed(provincesToday, 'danger')
		},
		national: { date: today, reading: national(todayPerProvince) },
		forecast: Array.from({ length: FORECAST_DAYS }, (_, i) => {
			const date = bangkokDay(Date.parse(`${today}T12:00:00+07:00`) + (i + 1) * DAY);
			return { date, reading: national(dayPerProvince(setRows, date)) };
		}),
		// #20: the five days before today, oldest first, from history_hour alone. A day with
		// more than 10 Provinces without a reading in it (the owner's rule on PR #33) has no reading,
		// whatever forecast rows exist for it.
		trend: Array.from({ length: 5 }, (_, i) => {
			const date = bangkokDay(Date.parse(`${today}T12:00:00+07:00`) - (5 - i) * DAY);
			const days = dayPerProvince(history, date);
			const missing = days.filter((d) => d === null).length;
			return { date, reading: missing > 10 ? null : national(days) };
		}),
		missingProvinces: todayPerProvince.filter((h) => h === null).length,
		fetchFailedBanner: !shown
	};
}

/**
 * #48: the Dashboard Image is tied to the latest Fetch Run with a status, the one that recorded it
 * last: the latest finish time, and at the same second the later attempt. Runs with no status have
 * not finished and never count.
 */
function lastToFinish(db: Db): number | null {
	const runs = db.$client.prepare('SELECT id, finished_at, status FROM fetch_run').all() as {
		id: number;
		finished_at: number | null;
		status: string | null;
	}[];
	let last: (typeof runs)[number] | null = null;
	for (const run of runs) {
		if (run.status === null) continue;
		const finished = run.finished_at ?? 0;
		const lastFinished = last?.finished_at ?? 0;
		if (!last || finished > lastFinished || (finished === lastFinished && run.id > last.id)) {
			last = run;
		}
	}
	return last?.id ?? null;
}

function listed(today: Dashboard['provinces'], at: DangerousRiskLevel) {
	return today
		.filter((p) => p.reading?.riskLevel === at)
		.map((p) => ({
			provCode: p.provCode,
			name: p.name,
			provinceHeatIndex: p.reading!.provinceHeatIndex
		}))
		.sort(
			(a, b) => b.provinceHeatIndex - a.provinceHeatIndex || (a.provCode < b.provCode ? -1 : 1)
		);
}

/** The Asia/Bangkok midnight that starts `date`, in epoch ms. */
const midnightOf = (date: string) => Date.parse(`${date}T00:00:00+07:00`);

/**
 * #63: a Point's day counts only when it holds each whole hour from 10:00 to 18:00, both ends
 * included. Its highest values are then over every hour it holds, the ones outside included.
 */
function dayOfPoint(rows: HourRow[], date: string) {
	const held = rows.map((r) => (r.time_epoch * 1000 - midnightOf(date)) / HOUR);
	for (let hour = 10; hour <= 18; hour++) if (!held.includes(hour)) return null;
	return {
		hi: Math.max(...rows.map((r) => heatIndexC(r.temp_c, r.humidity))),
		temp: Math.max(...rows.map((r) => r.temp_c))
	};
}

/**
 * For each Province, the day at its one Point on `date` (#62), or null when that day does not count,
 * whatever other khet's rows exist.
 */
function dayPerProvince(rows: HourRow[], date: string) {
	const byPoint = Map.groupBy(
		rows.filter((r) => r.date_bkk === date),
		(r) => r.point_id
	);
	return provinces.map(({ point }) => dayOfPoint(byPoint.get(point.dist_code) ?? [], date));
}

/**
 * The national values of #19: the means over the Provinces with a reading, a missing Province
 * left out, each taken over unrounded values and rounded half up to 0.1 after.
 */
function national(days: ({ hi: number; temp: number } | null)[]) {
	const read = days.filter((d) => d !== null);
	if (read.length === 0) return null;
	const nationalHeatIndex = rounded(read.reduce((s, h) => s + h.hi, 0) / read.length);
	return {
		nationalHeatIndex,
		riskLevel: level(nationalHeatIndex),
		maxTempC: round1(read.reduce((s, h) => s + h.temp, 0) / read.length)
	};
}

/** What /health must answer for that page at `now`: 503 with no set, a set over 13 hours old, or
 * more than 10 Provinces without a reading. */
export function expectedHealth(dashboard: Dashboard, now: number): Health {
	const problems: Health['body']['problems'] = [];
	if (!dashboard.fetchedAt) problems.push('no-forecast');
	else if (now - dashboard.fetchedAt.getTime() > 13 * HOUR) problems.push('stale');
	if (dashboard.missingProvinces > 10) problems.push('missing-provinces');
	return {
		httpStatus: problems.length ? 503 : 200,
		body: {
			status: problems.length ? 'unavailable' : 'ok',
			problems,
			fetchedAt: dashboard.fetchedAt?.toISOString() ?? null,
			missingProvinces: dashboard.missingProvinces
		}
	};
}

/** A Forecast Set to seed: which Points it holds and when they were fetched. */
export type SetSeed = {
	slot: number;
	/** Fetch time of each Point in epoch milliseconds, on a whole second as SQLite keeps it. */
	fetchedAt: (pointIndex: number) => number | null;
	/** Humidity of the set, so two sets never give the same reading. */
	humidity: number;
	/** The hours of day 0, 1 or 2 of the set a Point holds, `usualHours` when not given. */
	hours?: HoursHeld;
	/** When the rows of the old khet were fetched; just before the set's first Point unless given. */
	oldKhetAt?: number;
	/** Added to every temperature of the set, so a cool set can leave the highest levels empty. */
	tempShiftC?: number;
};

/** The Asia/Bangkok hours a Point holds on a day, the first day being 0. */
export type HoursHeld = (pointIndex: number, day: number) => readonly number[];

/** The hours a day must hold to count. */
export const MIDDAY = [10, 11, 12, 13, 14, 15, 16, 17, 18];

/**
 * A day that counts. One Point in three also holds 09:00 and another 19:00, the hottest hours of
 * their days, so leaving out an hour outside 10:00 to 18:00 changes what the page shows.
 */
export const usualHours: HoursHeld = (index) =>
	[MIDDAY, [9, ...MIDDAY], [...MIDDAY, 19]][index % 3];

const hourShiftC = (hour: number) => (hour < 10 || hour > 18 ? 0.5 : hour === 12 ? 0 : -1);

/** The slot's day and the `days - 1` days after it. */
export const daysFrom = (slot: number, days: number) =>
	Array.from({ length: days }, (_, day) => bangkokDay(slot + day * DAY));

/** The instant `hour` starts on `date`, Asia/Bangkok, in epoch ms. */
export const hourOn = (date: string, hour: number) => midnightOf(date) + hour * HOUR;

/** The temperature every seeded or faked forecast gives a Point, so Provinces differ. */
export const pointTempC = (pointIndex: number) => 30 + (pointIndex % 11);

/**
 * What makes a row one of the old khet's: hotter than every Point, so a page that reads it shows
 * it. Its days hold all of MIDDAY, so they would count even where Bangkok's Point has none that does.
 */
const OLD_KHET_ROW = { point_id: OLD_KHET, temp_c: 50 };
const oldKhetHours = (index: number) => (index === 0 ? MIDDAY : []);

/** When a seeded set's rows of the old khet were fetched, in epoch ms. */
export function oldKhetFetch(seed: SetSeed): number {
	const fetched = points.map((_, index) => seed.fetchedAt(index)).filter((t) => t !== null);
	return (
		seed.oldKhetAt ?? (fetched.length ? Math.min(...fetched) : seed.slot + 7 * SECOND) - 5 * SECOND
	);
}

/**
 * Rows for a set: each Point's hours on the slot's day and the next two, a degree warmer each day,
 * so a card that reads the wrong day shows a different value.
 */
export function setRows(seed: SetSeed) {
	const { hours = usualHours } = seed;
	const days = daysFrom(seed.slot, 3);
	return points.flatMap((point, index) => {
		const fetched = seed.fetchedAt(index);
		if (fetched === null) return [];
		return days.flatMap((date, day) =>
			hours(index, day).map((hour) => ({
				point_id: point.dist_code,
				time_epoch: hourOn(date, hour) / 1000,
				date_bkk: date,
				fetched_at: fetched / 1000,
				scheduled_slot: seed.slot / 1000,
				temp_c: pointTempC(index) + (seed.tempShiftC ?? 0) + day + hourShiftC(hour),
				humidity: seed.humidity,
				heatindex_c: 0
			}))
		);
	});
}

/** A day of history to seed, and the hours each Point holds of it, `usualHours` when not given. */
export type HistorySeed = { date: string; hours?: (pointIndex: number) => readonly number[] };

/**
 * History rows for a day. The temperature moves with the day of the month, so trend days differ
 * from each other and from every forecast day.
 */
function historyRows({ date, hours = (index) => usualHours(index, 0) }: HistorySeed) {
	const shift = (Number(date.slice(8)) % 4) - 2.5;
	return points.flatMap((point, index) =>
		hours(index).map((hour) => {
			const time = hourOn(date, hour);
			return {
				point_id: point.dist_code,
				time_epoch: time / 1000,
				date_bkk: date,
				fetched_at: time / 1000 + DAY / 1000,
				temp_c: pointTempC(index) + shift + hourShiftC(hour),
				humidity: 65,
				heatindex_c: 0
			};
		})
	);
}

/** Writes recorded history and a finished Fetch Run, as a finishing transaction does. */
export function writeHistory(db: Db, seeds: HistorySeed[]) {
	const sqlite = db.$client;
	sqlite.transaction(() => {
		for (const seed of seeds) {
			insertHistory(sqlite, historyRows(seed));
			const oldKhet = historyRows({ date: seed.date, hours: oldKhetHours });
			insertHistory(
				sqlite,
				oldKhet.map((row) => ({ ...row, ...OLD_KHET_ROW }))
			);
		}
		sqlite
			.prepare(
				"INSERT INTO fetch_run (scheduled_slot, attempt, started_at, finished_at, status) VALUES (0, 1, 0, 0, 'failed')"
			)
			.run();
	})();
}

function insertHistory(sqlite: Database.Database, rows: ReturnType<typeof historyRows>) {
	const hour = sqlite.prepare(
		'INSERT OR IGNORE INTO history_hour (point_id, time_epoch, date_bkk, fetched_at, temp_c, humidity, heatindex_c) VALUES (@point_id, @time_epoch, @date_bkk, @fetched_at, @temp_c, @humidity, @heatindex_c)'
	);
	for (const row of rows) hour.run(row);
}

/**
 * Writes the sets and a finished Fetch Run for each in one transaction. Without `finishedAt` each
 * slot also holds rows of OLD_KHET, and those alone when no Point was fetched. With it, it is an
 * attempt finishing: it first deletes the slots expired at that instant, by their Points' oldest
 * fetch or, without Points, by any row's, and appends the history of the day before each set's slot
 * for the set's Points, as #20's attempts do, with the hours the set holds of its first day. So an
 * attempt with short days can add no history row at all, and only the count of finished runs then
 * tells the page's cache about it.
 */
export function writeSets(db: Db, seeds: SetSeed[], finishedAt?: number) {
	const sqlite = db.$client;
	const hour = sqlite.prepare(
		'INSERT OR IGNORE INTO forecast_hour (point_id, time_epoch, date_bkk, fetched_at, scheduled_slot, temp_c, humidity, heatindex_c) VALUES (@point_id, @time_epoch, @date_bkk, @fetched_at, @scheduled_slot, @temp_c, @humidity, @heatindex_c)'
	);
	const run = sqlite.prepare(
		"INSERT INTO fetch_run (scheduled_slot, attempt, started_at, finished_at, status) VALUES (?, 1, ?, ?, 'partial')"
	);
	sqlite.transaction(() => {
		if (finishedAt !== undefined) {
			const drop = sqlite.prepare('DELETE FROM forecast_hour WHERE scheduled_slot = ?');
			for (const { slot, set, any } of oldestFetches(db)) {
				if ((set ?? any) * 1000 + TTL < finishedAt) drop.run(slot);
			}
		}
		for (const seed of seeds) {
			const rows = setRows(seed);
			for (const row of rows) hour.run(row);
			if (finishedAt === undefined) {
				const oldKhet = {
					...seed,
					fetchedAt: (i: number) => (i === 0 ? oldKhetFetch(seed) : null),
					hours: oldKhetHours
				};
				for (const row of setRows(oldKhet)) hour.run({ ...row, ...OLD_KHET_ROW });
			} else {
				const yesterday = bangkokDay(seed.slot - DAY);
				insertHistory(
					sqlite,
					historyRows({
						date: yesterday,
						hours: (index) =>
							seed.fetchedAt(index) === null ? [] : (seed.hours ?? usualHours)(index, 0)
					})
				);
			}
			const started = Math.min(...rows.map((r) => r.fetched_at), seed.slot / 1000);
			run.run(seed.slot / 1000, started, started);
		}
	})();
}
