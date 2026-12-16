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
import { DAY, HOUR } from './units.ts';
import type { Health } from '../../health.ts';

/**
 * The rules of #19, #20, #21, #48, #60, #62, #63, #65 and #66 for what the page and /health show, written
 * from the tickets and not from dashboard.ts: they read the rows straight from SQLite and share no
 * code with the read model except the Heat Index formula, the reference data and the types. The
 * rounding and the Risk Level bands are written again here from GLOSSARY.md.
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

/** The forecast days after today that every check asks the read model for. */
export const FORECAST_DAYS = 2;

/** An hour as point_hour stores it. */
type HourRow = {
	point_id: string;
	time_epoch: number;
	date_bkk: string;
	temp_c: number;
	humidity: number;
};

const isPoint = new Set(points.map((point) => point.dist_code));

let migrated: Buffer | undefined;

/**
 * An in-memory database with the app's migrations applied and the WeatherAPI rows below, copied from
 * one template, or a copy of `from` (a serialized database).
 */
export function freshDb(from?: Buffer): Db {
	if (!migrated) {
		const template = openDb(':memory:');
		writeWeatherApiRows(template);
		migrated = template.$client.serialize();
		template.$client.close();
	}
	return drizzle(new Database(from ?? migrated), { schema });
}

/** The Asia/Bangkok day of an instant. Thailand keeps UTC+7 all year. */
export const bangkokDay = (ms: number) => new Date(ms + 7 * HOUR).toISOString().slice(0, 10);

/**
 * Rows of the WeatherAPI job in its own tables, which no value on the page may come from (#65): a
 * finished run for each status and, for three Points, hours hotter than any TMD ones on every day a
 * check shows.
 */
function writeWeatherApiRows(db: Db) {
	const { $client: sqlite } = db;
	const run = sqlite.prepare(
		'INSERT INTO fetch_run (id, scheduled_slot, attempt, started_at, finished_at, status, forecast_points) VALUES (?, ?, 1, 0, 0, ?, 77)'
	);
	const aLaterSlot = Date.parse('2026-04-20T11:00:00Z') / 1000;
	['ok', 'partial', 'failed'].forEach((status, i) => run.run(1000 + i, aLaterSlot, status));
	const columns = 'point_id, time_epoch, date_bkk, fetched_at, temp_c, humidity, heatindex_c';
	const forecast = sqlite.prepare(
		`INSERT INTO forecast_hour (scheduled_slot, ${columns}) VALUES (${aLaterSlot}, ?, ?, ?, ${aLaterSlot}, 45, 90, 99)`
	);
	const history = sqlite.prepare(
		`INSERT INTO history_hour (${columns}) VALUES (?, ?, ?, ${aLaterSlot}, 45, 90, 99)`
	);
	for (const date of daysFrom(Date.parse('2026-04-08T12:00:00+07:00'), 10)) {
		for (const { dist_code } of [points[0], points[38], points[76]]) {
			for (const hour of MIDDAY) {
				const row = [dist_code, hourOn(date, hour) / 1000, date];
				forecast.run(row);
				history.run(row);
			}
		}
	}
}

/** What the page must show at `now` for the rows in `db`. */
export function expectedDashboard(db: Db, now: number): Dashboard {
	const today = bangkokDay(now);
	const hours = db.$client
		.prepare('SELECT point_id, time_epoch, date_bkk, temp_c, humidity FROM point_hour')
		.all() as HourRow[];
	const fetches = db.$client.prepare('SELECT point_id, fetched_at FROM point_fetch').all() as {
		point_id: string;
		fetched_at: number;
	}[];
	// #60: a Point's forecast may be shown until its last fetch is exactly 24 hours old, its past days
	// for ever.
	const expiry = new Map(
		fetches.filter((f) => isPoint.has(f.point_id)).map((f) => [f.point_id, f.fetched_at + DAY])
	);
	const isUnexpired = (pointId: string) => now <= (expiry.get(pointId) ?? -Infinity);
	const byDate = Map.groupBy(hours, (row) => row.date_bkk);
	const heldOn = (date: string) => byDate.get(date) ?? [];
	const unexpiredOn = (date: string) => heldOn(date).filter((row) => isUnexpired(row.point_id));

	const todayPerProvince = dayPerProvince(unexpiredOn(today), today);
	const outlook = Array.from({ length: FORECAST_DAYS }, (_, i) => {
		const date = bangkokDay(Date.parse(`${today}T12:00:00+07:00`) + (i + 1) * DAY);
		return { date, days: dayPerProvince(unexpiredOn(date), date) };
	});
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
				maxTempC: round1(day.temp)
			}
		};
	});
	// #48: the Dashboard Image goes when the first Point whose value it shows expires.
	const expiriesShown = provinces.flatMap(({ point }, i) =>
		[todayPerProvince, ...outlook.map((day) => day.days)].some((days) => days[i] !== null)
			? [expiry.get(point.dist_code)!]
			: []
	);
	return {
		today,
		...fetchRuns(db),
		firstExpiry: expiriesShown.length ? new Date(Math.min(...expiriesShown)) : null,
		provinces: provincesToday,
		// #21: the Provinces at each of the two highest levels, the highest Province Heat Index
		// first and, at the same value, the lower province code first.
		dangerousProvinces: {
			'extreme-danger': listed(provincesToday, 'extreme-danger'),
			danger: listed(provincesToday, 'danger')
		},
		national: { date: today, reading: national(todayPerProvince) },
		forecast: outlook.map(({ date, days }) => ({ date, reading: national(days) })),
		// #20: the five days before today, oldest first, whatever the age of their Points. A day with
		// more than 10 Provinces without a reading in it (the owner's rule on PR #33) has no reading.
		trend: Array.from({ length: 5 }, (_, i) => {
			const date = bangkokDay(Date.parse(`${today}T12:00:00+07:00`) - (5 - i) * DAY);
			const days = dayPerProvince(heldOn(date), date);
			const missing = days.filter((d) => d === null).length;
			return { date, reading: missing > 10 ? null : national(days) };
		}),
		missingProvinces: todayPerProvince.filter((h) => h === null).length,
		fetchFailedBanner: !points.some((point) => isUnexpired(point.dist_code))
	};
}

/**
 * What the Fetch Runs say. #60: the Data Time is the latest slot whose attempts together fetched at
 * least 67 Points; an attempt asks only for Points its slot lacks, so their counts add up. #48: the
 * Dashboard Image is tied to the latest Fetch Run with a status, the one that started last; a run
 * with no status has not finished and never counts.
 */
function fetchRuns(db: Db): Pick<Dashboard, 'dataTime' | 'latestRun'> {
	const runs = db.$client
		.prepare(
			'SELECT id, scheduled_slot, fetched_points FROM hourly_fetch_run WHERE status IS NOT NULL ORDER BY id'
		)
		.all() as { id: number; scheduled_slot: number; fetched_points: number }[];
	const slotsWithData = [...Map.groupBy(runs, (run) => run.scheduled_slot)].flatMap(
		([slot, attempts]) =>
			attempts.reduce((sum, run) => sum + run.fetched_points, 0) >= 67 ? [slot] : []
	);
	const latest = runs.at(-1);
	return {
		dataTime: slotsWithData.length ? new Date(Math.max(...slotsWithData)) : null,
		latestRun: latest ? { id: latest.id, scheduledSlot: new Date(latest.scheduled_slot) } : null
	};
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
 * For each Province, the day at its one Point (#62) in the rows of `date`, or null when that day does not count,
 * whatever other khet's rows exist.
 */
function dayPerProvince(rows: HourRow[], date: string) {
	const byPoint = Map.groupBy(rows, (r) => r.point_id);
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

/**
 * What /health must answer for that page at `now`. #66: 503 with no unexpired Point, when no slot
 * ever had 67 Points, with a Data Time over 3 hours old, or with more than 10 Provinces without a
 * reading. Each cause has its own name, and all that hold are listed in this order.
 */
export function expectedHealth(dashboard: Dashboard, now: number): Health {
	const { dataTime, missingProvinces, fetchFailedBanner } = dashboard;
	const causes: Record<Health['body']['problems'][number], boolean> = {
		'no-forecast': fetchFailedBanner,
		'no-data-time': !dataTime,
		stale: !!dataTime && now > dataTime.getTime() + 3 * HOUR,
		'missing-provinces': missingProvinces > 10
	};
	const problems = (Object.keys(causes) as (keyof typeof causes)[]).filter((name) => causes[name]);
	return {
		httpStatus: problems.length ? 503 : 200,
		body: {
			status: problems.length ? 'unavailable' : 'ok',
			problems,
			dataTime: dataTime?.toISOString() ?? null,
			missingProvinces
		}
	};
}

/** What the attempts of one Scheduled Slot brought, to seed. */
export type SlotSeed = {
	slot: number;
	/** When each Point was fetched, in epoch ms, or null when every attempt failed for it. */
	fetchedAt: (pointIndex: number) => number | null;
	/** Humidity of the slot, so two slots never give the same reading. */
	humidity: number;
	/** The hours of day 0, 1 or 2 a Point got, `usualHours` when not given. */
	hours?: HoursHeld;
	/** When the old khet was fetched, or null when this slot did not fetch it. */
	oldKhetAt: number | null;
	/** Added to every temperature of the slot, so a cool one can leave the highest levels empty. */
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

export const hourShiftC = (hour: number) => (hour < 10 || hour > 18 ? 0.5 : hour === 12 ? 0 : -1);

/** The slot's day and the `days - 1` days after it. */
export const daysFrom = (slot: number, days: number) =>
	Array.from({ length: days }, (_, day) => bangkokDay(slot + day * DAY));

/** The instant `hour` starts on `date`, Asia/Bangkok, in epoch ms. */
export const hourOn = (date: string, hour: number) => midnightOf(date) + hour * HOUR;

/**
 * The temperature every seeded or faked forecast gives a Point, so Provinces differ. Its hundredths
 * make the page round.
 */
export const pointTempC = (pointIndex: number) => 30.04 + (pointIndex % 11) * 1.01;

/**
 * The hours of a slot's Points: the slot's day and the next two, a degree warmer each day, so a card
 * that reads the wrong day shows a different value.
 */
function slotHours(seed: SlotSeed): HourRow[] {
	const { hours = usualHours } = seed;
	return points.flatMap((point, index) =>
		seed.fetchedAt(index) === null
			? []
			: daysFrom(seed.slot, 3).flatMap((date, day) =>
					hours(index, day).map((hour) => ({
						point_id: point.dist_code,
						time_epoch: hourOn(date, hour) / 1000,
						date_bkk: date,
						temp_c: pointTempC(index) + (seed.tempShiftC ?? 0) + day + hourShiftC(hour),
						humidity: seed.humidity
					}))
				)
	);
}

/**
 * The old khet's hours: hotter than every Point's, so a page that reads them shows it. Its days hold
 * all of MIDDAY, so they would count even where Bangkok's Point has none that does.
 */
const oldKhetHours = (dates: string[]): HourRow[] =>
	dates.flatMap((date) =>
		MIDDAY.map((hour) => ({
			point_id: OLD_KHET,
			time_epoch: hourOn(date, hour) / 1000,
			date_bkk: date,
			temp_c: 50,
			humidity: 50
		}))
	);

/** A past day to seed, and the hours each Point holds of it, `usualHours` when not given. */
export type HistorySeed = { date: string; hours?: (pointIndex: number) => readonly number[] };

/**
 * Writes the hours past fetches left for whole days. The temperature moves with the day of the
 * month, so trend days differ from each other and from every forecast day.
 */
export function writeHistory(db: Db, seeds: HistorySeed[]) {
	db.$client.transaction(() => {
		for (const { date, hours = (index: number) => usualHours(index, 0) } of seeds) {
			const shift = (Number(date.slice(8)) % 4) - 2.5;
			const rows = points.flatMap((point, index) =>
				hours(index).map((hour) => ({
					point_id: point.dist_code,
					time_epoch: hourOn(date, hour) / 1000,
					date_bkk: date,
					temp_c: pointTempC(index) + shift + hourShiftC(hour),
					humidity: 65
				}))
			);
			writeHours(db.$client, [...rows, ...oldKhetHours([date])]);
		}
	})();
}

function writeHours(sqlite: Database.Database, rows: HourRow[]) {
	const hour = sqlite.prepare(
		'INSERT OR REPLACE INTO point_hour (point_id, time_epoch, date_bkk, temp_c, humidity) VALUES (@point_id, @time_epoch, @date_bkk, @temp_c, @humidity)'
	);
	for (const row of rows) hour.run(row);
}

/**
 * Writes each slot's attempts, one for each instant at which it fetched a Point, as the transactions
 * that finish them do.
 */
export function writeSlots(db: Db, seeds: SlotSeed[]) {
	const sqlite = db.$client;
	const fetch = sqlite.prepare(
		'INSERT OR REPLACE INTO point_fetch (point_id, scheduled_slot, fetched_at) VALUES (?, ?, ?)'
	);
	const attemptsOf = sqlite
		.prepare(
			'SELECT count(*), coalesce(sum(fetched_points), 0) FROM hourly_fetch_run WHERE scheduled_slot = ?'
		)
		.raw();
	const run = sqlite.prepare(
		'INSERT INTO hourly_fetch_run (scheduled_slot, attempt, started_at, finished_at, status, slot_points, fetched_points) VALUES (?, ?, ?, ?, ?, ?, ?)'
	);
	sqlite.transaction(() => {
		for (const seed of seeds) {
			const { slot, oldKhetAt } = seed;
			writeHours(sqlite, slotHours(seed));
			if (oldKhetAt !== null) {
				writeHours(sqlite, oldKhetHours(daysFrom(slot, 3)));
				fetch.run(OLD_KHET, slot, oldKhetAt);
			}
			const fetched = points.flatMap((point, index) => {
				const at = seed.fetchedAt(index);
				return at === null ? [] : [{ pointId: point.dist_code, at }];
			});
			for (const { pointId, at } of fetched) fetch.run(pointId, slot, at);
			const byInstant = Map.groupBy(fetched, ({ at }) => at);
			const instants = byInstant.size ? [...byInstant.keys()].sort((a, b) => a - b) : [slot];
			for (const at of instants) {
				const [attempts, before] = attemptsOf.get(slot) as [number, number];
				const count = byInstant.get(at)?.length ?? 0;
				const slotPoints = before + count;
				const status = slotPoints === 0 ? 'failed' : slotPoints === 77 ? 'ok' : 'partial';
				run.run(slot, attempts + 1, slot, at, status, slotPoints, count);
			}
		}
	})();
}
