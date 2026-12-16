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
 * The rules of #14, #18, #19, #20 and #21 for what the page and /health show, written from the tickets and not
 * from dashboard.ts: they read the rows straight from SQLite and share no code with the read model
 * except the Heat Index formula, the reference data and the types. The rounding and the Risk Level
 * bands are written again here from GLOSSARY.md.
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
type HourRow = { point_id: string; date_bkk: string; temp_c: number; humidity: number };

type Row = HourRow & { scheduled_slot: number };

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
	const rows = db.$client
		.prepare('SELECT point_id, date_bkk, scheduled_slot, temp_c, humidity FROM forecast_hour')
		.all() as Row[];
	// A Forecast Set is one Scheduled Slot's rows of Points. It is as old as its oldest fetch and may
	// be shown until that fetch is exactly 24 hours old. A slot with rows of other khet only has none.
	const showable = oldestFetches(db).flatMap(({ slot, set }) =>
		set !== null && now <= set * 1000 + TTL ? [[slot, set]] : []
	);
	const shown = showable.sort(([a], [b]) => b - a)[0];
	const today = bangkokDay(now);

	const setRows = shown ? rows.filter((r) => r.scheduled_slot === shown[0]) : [];
	const history = db.$client
		.prepare('SELECT point_id, date_bkk, temp_c, humidity FROM history_hour')
		.all() as HourRow[];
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
		// #20: the five days before today, oldest first, from history_hour alone. A day without
		// history, or with more than 10 Provinces missing it (the owner's rule on PR #33), has no
		// reading, whatever forecast rows exist for it.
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

/**
 * For each Province, the Daily Max Heat Index and the highest temperature at its one Point on
 * `date` (#62), or null when that Point has no hour that day, whatever other khet's rows exist.
 */
function dayPerProvince(rows: HourRow[], date: string) {
	const dayRows = rows.filter((r) => r.date_bkk === date);
	return provinces.map(({ point }) => {
		const hours = dayRows.filter((r) => r.point_id === point.dist_code);
		if (hours.length === 0) return null;
		return {
			hi: Math.max(...hours.map((h) => heatIndexC(h.temp_c, h.humidity))),
			temp: Math.max(...hours.map((h) => h.temp_c))
		};
	});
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
	/** When the rows of the old khet were fetched; just before the set's first Point unless given. */
	oldKhetAt?: number;
	/** Added to every temperature of the set, so a cool set can leave the highest levels empty. */
	tempShiftC?: number;
};

/** 12:00 Asia/Bangkok on the slot's day and the `days - 1` days after it, in epoch ms. */
export function noons(slot: number, days: number): number[] {
	const first = Date.parse(`${bangkokDay(slot)}T12:00:00+07:00`);
	return Array.from({ length: days }, (_, day) => first + day * DAY);
}

/** The temperature every seeded or faked forecast gives a Point, so Provinces differ. */
export const pointTempC = (pointIndex: number) => 30 + (pointIndex % 11);

/** What makes a row one of the old khet's: hotter than every Point, so a page that reads it shows it. */
const OLD_KHET_ROW = { point_id: OLD_KHET, temp_c: 50 };

/** When a seeded set's rows of the old khet were fetched, in epoch ms. */
export function oldKhetFetch(seed: SetSeed): number {
	const fetched = points.map((_, index) => seed.fetchedAt(index)).filter((t) => t !== null);
	return (
		seed.oldKhetAt ?? (fetched.length ? Math.min(...fetched) : seed.slot + 7 * SECOND) - 5 * SECOND
	);
}

/**
 * Rows for a set: each Point gets 12:00 Asia/Bangkok on the slot's day and the next two, a degree
 * warmer each day, so a card that reads the wrong day shows a different value.
 */
export function setRows(seed: SetSeed) {
	return points.flatMap((point, index) => {
		const fetched = seed.fetchedAt(index);
		if (fetched === null) return [];
		return noons(seed.slot, 3).map((time, day) => {
			return {
				point_id: point.dist_code,
				time_epoch: time / 1000,
				date_bkk: bangkokDay(time),
				fetched_at: fetched / 1000,
				scheduled_slot: seed.slot / 1000,
				temp_c: pointTempC(index) + (seed.tempShiftC ?? 0) + day,
				humidity: seed.humidity,
				heatindex_c: 0
			};
		});
	});
}

/** A day of history to seed, and which Points it lacks. */
export type HistorySeed = { date: string; lacks?: (pointIndex: number) => boolean };

/**
 * History rows for a day: 12:00 and 13:00 Asia/Bangkok for each Point it does not lack. The read
 * model takes any hours there are, so two are enough. The temperature moves with the day of the
 * month, so trend days differ from each other and from every forecast day.
 */
function historyRows(seed: HistorySeed) {
	const shift = (Number(seed.date.slice(8)) % 4) - 2.5;
	return points.flatMap((point, index) =>
		seed.lacks?.(index)
			? []
			: [12, 13].map((hour) => {
					const time = Date.parse(`${seed.date}T${hour}:00:00+07:00`);
					return {
						point_id: point.dist_code,
						time_epoch: time / 1000,
						date_bkk: seed.date,
						fetched_at: time / 1000 + DAY / 1000,
						temp_c: pointTempC(index) + shift + (hour - 12) / 2,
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
			const rows = historyRows(seed);
			insertHistory(sqlite, rows);
			insertHistory(
				sqlite,
				rows.slice(0, 2).map((row) => ({ ...row, ...OLD_KHET_ROW }))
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
 * for the set's Points, as #20's attempts do.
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
					fetchedAt: (i: number) => (i === 0 ? oldKhetFetch(seed) : null)
				};
				for (const row of setRows(oldKhet)) hour.run({ ...row, ...OLD_KHET_ROW });
			} else {
				const yesterday = bangkokDay(seed.slot - DAY);
				insertHistory(
					sqlite,
					historyRows({ date: yesterday, lacks: (index) => seed.fetchedAt(index) === null })
				);
			}
			const started = Math.min(...rows.map((r) => r.fetched_at), seed.slot / 1000);
			run.run(seed.slot / 1000, started, started);
		}
	})();
}
