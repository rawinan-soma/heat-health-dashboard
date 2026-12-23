import { heatIndexC, type RiskLevel, type RoundedHeatIndex } from '../../../heat-index.ts';
import { points, provinces } from '../../../reference/index.ts';
import { regions } from '../../../reference/regions.ts';
import type { Dashboard } from '../../dashboard.ts';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { openDb, type Db } from '../../db/client.ts';
import * as schema from '../../db/schema.ts';
import { OLD_KHET } from '../old-khet.ts';
import { DAY, HOUR } from './units.ts';
import type { Health } from '../../health.ts';

/**
 * The rules of #19, #20, #48, #60, #62, #63, #65, #66, #82, #87, #93 and #95 for what the page and
 * /health show, written from the tickets and not from dashboard.ts: they read the rows straight from SQLite
 * and share no code with the read model except the Heat Index formula, the reference data and the
 * types. The rounding and the Risk Level bands are written again here from GLOSSARY.md.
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

/** A Point's day after tomorrow as weatherapi_point_day stores it (#87). */
type WeatherApiRow = {
	point_id: string;
	date_bkk: string;
	daily_max_heat_index: number;
	max_temp_c: number;
	scheduled_slot: number;
	fetched_at: number;
};

const isPoint = new Set(points.map((point) => point.dist_code));

let migrated: Buffer | undefined;

/**
 * An in-memory database with the app's migrations applied, copied from one template, or a copy of
 * `from` (a serialized database).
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
	const [tomorrow, dayAfter] = [1, 2].map((days) =>
		bangkokDay(Date.parse(`${today}T12:00:00+07:00`) + days * DAY)
	);
	const tomorrowPerProvince = dayPerProvince(unexpiredOn(tomorrow), tomorrow, true);
	// #87: the day after tomorrow comes from WeatherAPI alone, each value until exactly 24 hours after
	// its own fetch.
	const weatherApi = new Map(
		(db.$client.prepare('SELECT * FROM weatherapi_point_day').all() as WeatherApiRow[])
			.filter((row) => row.date_bkk === dayAfter && now <= row.fetched_at + DAY)
			.map((row) => [row.point_id, row])
	);
	const dayAfterRows = provinces.map(({ point }) => weatherApi.get(point.dist_code) ?? null);
	const dayAfterPerProvince = dayAfterRows.map(
		(row) => row && { hi: row.daily_max_heat_index, temp: row.max_temp_c, coveredUntil: null }
	);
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
	// #48, #87: the Dashboard Image goes when the first value it shows, from TMD or WeatherAPI, expires.
	const expiriesShown = provinces.flatMap(({ point }, i) => [
		...(todayPerProvince[i] || tomorrowPerProvince[i] ? [expiry.get(point.dist_code)!] : []),
		...(dayAfterRows[i] ? [dayAfterRows[i].fetched_at + DAY] : [])
	]);
	return {
		today,
		...fetchRuns(db),
		firstExpiry: expiriesShown.length ? new Date(Math.min(...expiriesShown)) : null,
		provinces: provincesToday,
		ranking: ranked(provincesToday),
		levelCounts: {
			'extreme-danger': countAt(provincesToday, 'extreme-danger'),
			danger: countAt(provincesToday, 'danger'),
			warning: countAt(provincesToday, 'warning'),
			watch: countAt(provincesToday, 'watch'),
			normal: countAt(provincesToday, null)
		},
		regions: (['north', 'central', 'northeast', 'east', 'west', 'south'] as const).map((code) =>
			regionToday(code, todayPerProvince)
		),
		national: { date: today, reading: national(todayPerProvince) },
		forecast: [
			{ date: tomorrow, reading: national(tomorrowPerProvince), source: 'tmd' },
			{ date: dayAfter, reading: national(dayAfterPerProvince), source: 'weatherapi' }
		],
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

/**
 * #93: the Provinces with a reading, the highest Province Heat Index first and, at the same rounded
 * value, the lower province code first.
 */
function ranked(today: Dashboard['provinces']): Dashboard['ranking'] {
	return today
		.flatMap(({ reading, ...province }) => (reading ? [{ ...province, reading }] : []))
		.sort(
			(a, b) =>
				b.reading.provinceHeatIndex - a.reading.provinceHeatIndex ||
				(a.provCode < b.provCode ? -1 : 1)
		);
}

/** How many Provinces with a reading are at a Risk Level, or normal for null. */
const countAt = (today: Dashboard['provinces'], at: RiskLevel | null) =>
	today.filter((p) => p.reading && p.reading.riskLevel === at).length;

/**
 * #95: the mean over the Region's Provinces with a reading, taken and rounded as the national one,
 * and none while fewer than half of its Provinces have a reading.
 */
function regionToday(code: string, days: (PointDay | null)[]): Dashboard['regions'][number] {
	const { region, name, provCodes } = regions.find((r) => r.region === code)!;
	const members = provCodes.map((prov) => days[provinces.findIndex((p) => p.prov_code === prov)]);
	const read = members.flatMap((day) => (day ? [day.hi] : []));
	if (read.length < members.length / 2) return { region, name, reading: null };
	const regionHeatIndex = rounded(read.reduce((sum, hi) => sum + hi, 0) / read.length);
	return { region, name, reading: { regionHeatIndex, riskLevel: level(regionHeatIndex) } };
}

/** The Asia/Bangkok midnight that starts `date`, in epoch ms. */
const midnightOf = (date: string) => Date.parse(`${date}T00:00:00+07:00`);

/**
 * #63: a Point's day counts when it holds each whole hour from 10:00 to 18:00, both ends included.
 * #82, #87 (ADR 0007): tomorrow, a day whose hours end before 18:00 also counts, as a Partial Day covered until its last hour, while it holds every hour from its first to its last.
 * Its highest values are over every hour it holds, the ones outside 10:00 to 18:00 included.
 */
function dayOfPoint(rows: HourRow[], date: string, partialAllowed: boolean): PointDay | null {
	if (rows.length === 0) return null;
	const held = rows.map((r) => (r.time_epoch * 1000 - midnightOf(date)) / HOUR);
	const values = {
		hi: Math.max(...rows.map((r) => heatIndexC(r.temp_c, r.humidity))),
		temp: Math.max(...rows.map((r) => r.temp_c))
	};
	const holdsFromTo = (from: number, to: number) => {
		for (let hour = from; hour <= to; hour++) if (!held.includes(hour)) return false;
		return true;
	};
	if (holdsFromTo(10, 18)) return { ...values, coveredUntil: null };
	const last = Math.max(...held);
	if (!partialAllowed || last >= 18 || !holdsFromTo(Math.min(...held), last)) return null;
	return { ...values, coveredUntil: last };
}

type PointDay = { hi: number; temp: number; coveredUntil: number | null };

/**
 * For each Province, the day at its one Point (#62) in the rows of `date`, or null when that day does not count,
 * whatever other khet's rows exist.
 */
function dayPerProvince(rows: HourRow[], date: string, partialAllowed = false) {
	const byPoint = Map.groupBy(rows, (r) => r.point_id);
	return provinces.map(({ point }) =>
		dayOfPoint(byPoint.get(point.dist_code) ?? [], date, partialAllowed)
	);
}

/**
 * The national values of #19: the means over the Provinces with a reading, a missing Province
 * left out, each taken over unrounded values and rounded half up to 0.1 after. #82: with a Partial
 * Day among them, covered until the earliest of their last hours.
 */
function national(days: (PointDay | null)[]) {
	const read = days.filter((d) => d !== null);
	if (read.length === 0) return null;
	const nationalHeatIndex = rounded(read.reduce((s, h) => s + h.hi, 0) / read.length);
	const partial = read.filter((d) => d.coveredUntil !== null).map((d) => d.coveredUntil!);
	return {
		nationalHeatIndex,
		riskLevel: level(nationalHeatIndex),
		maxTempC: round1(read.reduce((s, h) => s + h.temp, 0) / read.length),
		...(partial.length > 0 ? { coveredUntil: Math.min(...partial) } : {})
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
	/** When WeatherAPI's attempt fetched each Point, or null when it failed; it made none unless given. */
	weatherApiAt?: (pointIndex: number) => number | null;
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
			if (seed.weatherApiAt) writeWeatherApi(db, { ...seed, fetchedAt: seed.weatherApiAt });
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

/**
 * Writes one WeatherAPI attempt of a slot, as the transaction that finishes it does. Its values are
 * near TMD's but never the same, and a slot's differ by its humidity and shift. The old khet's is
 * hotter than every Point's.
 */
export function writeWeatherApi(
	db: Db,
	seed: Pick<SlotSeed, 'slot' | 'fetchedAt' | 'humidity' | 'tempShiftC'>
) {
	const { slot, tempShiftC = 0, humidity } = seed;
	const sqlite = db.$client;
	const rows = points.flatMap((point, index): WeatherApiRow[] => {
		const at = seed.fetchedAt(index);
		if (at === null) return [];
		const temp = pointTempC(index) + tempShiftC + 1.37;
		return [weatherApiRow(slot, at, point.dist_code, heatIndexC(temp, humidity), temp)];
	});
	const finishedAt = Math.max(slot, ...rows.map((row) => row.fetched_at));
	const day = sqlite.prepare(
		'INSERT OR REPLACE INTO weatherapi_point_day (point_id, date_bkk, daily_max_heat_index, max_temp_c, scheduled_slot, fetched_at) VALUES (@point_id, @date_bkk, @daily_max_heat_index, @max_temp_c, @scheduled_slot, @fetched_at)'
	);
	const run = sqlite.prepare(
		'INSERT INTO weatherapi_fetch_run (scheduled_slot, attempt, started_at, finished_at, status, slot_points, fetched_points, requests) SELECT @slot, count(*) + 1, @slot, @finishedAt, @status, @fetched, @fetched, 77 FROM weatherapi_fetch_run WHERE scheduled_slot = @slot'
	);
	const status = rows.length === 0 ? 'failed' : rows.length === 77 ? 'ok' : 'partial';
	sqlite.transaction(() => {
		for (const row of [...rows, weatherApiRow(slot, finishedAt, OLD_KHET, 70, 50)]) day.run(row);
		run.run({ slot, finishedAt, status, fetched: rows.length });
	})();
}

const weatherApiRow = (
	slot: number,
	fetchedAt: number,
	pointId: string,
	heatIndex: number,
	temp: number
): WeatherApiRow => ({
	point_id: pointId,
	date_bkk: daysFrom(slot, 3)[2],
	daily_max_heat_index: heatIndex,
	max_temp_c: temp,
	scheduled_slot: slot,
	fetched_at: fetchedAt
});
