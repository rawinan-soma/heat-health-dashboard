import { and, count, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import {
	heatIndexC,
	riskLevel,
	roundHeatIndex,
	roundTenth,
	dangerousRiskLevels,
	type DangerousRiskLevel,
	type RiskLevel,
	type RoundedHeatIndex
} from '../heat-index.ts';
import { provinces } from '../reference/index.ts';
import { addDays, dateBkk, hourBkk } from './bangkok-time.ts';
import type { Db } from './db/client.ts';
import { fetchRun, forecastHour, historyHour } from './db/schema.ts';
import { latestForecastSet, type ForecastSet } from './forecast-set.ts';
import { MAX_MISSING_PROVINCES } from './health.ts';

/**
 * Today's values of a Province. A Province whose Point lacks any of MIDDAY_HOURS today has no
 * reading.
 */
export type ProvinceReading = {
	provinceHeatIndex: RoundedHeatIndex;
	/** null below 27.0 °C: the Province is normal. */
	riskLevel: RiskLevel | null;
	/** The highest temperature today at the Province's Point. */
	maxTempC: number;
};

export type ProvinceToday = {
	provCode: string;
	name: string;
	reading: ProvinceReading | null;
};

export type DangerousProvince = {
	provCode: string;
	name: string;
	provinceHeatIndex: RoundedHeatIndex;
};

/**
 * A day's national values over the Provinces with a reading that day; a Province with no reading
 * is left out, not counted as zero. Each mean is taken over unrounded values and rounded after.
 */
export type NationalReading = {
	nationalHeatIndex: RoundedHeatIndex;
	/** null below 27.0 °C. */
	riskLevel: RiskLevel | null;
	/** The mean of the Provinces' highest temperatures. */
	maxTempC: number;
};

/**
 * A day's national values, or null when no Province has a reading that day in the data the day
 * comes from: the Forecast Set on show for today and the forecast, history for the trend.
 */
export type NationalDay = { date: string; reading: NationalReading | null };

/** The trend shows this many days before today. */
export const TREND_DAYS = 5;

export type Dashboard = {
	/** The Asia/Bangkok day the page shows, YYYY-MM-DD. */
	today: string;
	/**
	 * When the Forecast Set on show was fetched (its oldest fetch), or null
	 * when there is none to show.
	 */
	fetchedAt: Date | null;
	/** The Forecast Set on show, or null when there is none to show. */
	forecastSet: ForecastSet | null;
	/**
	 * The latest Fetch Run with a status, read with the rest of the page, or null before any run
	 * finished. A Dashboard Image is ready only while it shows this run.
	 */
	latestFinishedRunId: number | null;
	provinces: ProvinceToday[];
	/**
	 * Today's Provinces at each listed Risk Level, hottest first, Provinces with the same Province
	 * Heat Index in the order of `provinces`. A level with no Province has an empty list.
	 */
	dangerousProvinces: Record<DangerousRiskLevel, DangerousProvince[]>;
	national: NationalDay;
	/** The configured number of days after today, in order, from the same Forecast Set. */
	forecast: NationalDay[];
	/**
	 * The TREND_DAYS days before today, oldest first, from recorded history only: never from a
	 * forecast, so a day with more than MAX_MISSING_PROVINCES Provinces without a reading in history
	 * has none itself. Shown whether or not a set is on show.
	 */
	trend: NationalDay[];
	/** How many Provinces have no reading today. */
	missingProvinces: number;
	/**
	 * The page warns that fetching failed only when no forecast that has not expired is left, so
	 * every Province is no data. A partial set shows its missing Provinces as no data, without it.
	 */
	fetchFailedBanner: boolean;
};

/**
 * A computed Dashboard and what it was computed from: how many Fetch Runs had finished, the last
 * history row, the day, and when the oldest hours of its Forecast Set expire (null with no set).
 */
export type DashboardCache = {
	finishedRuns: number;
	lastHistoryRow: number | null;
	today: string;
	forecastDays: number;
	expiresAt: Date | null;
	dashboard: Dashboard;
};

/**
 * A cached Dashboard still holds while no Fetch Run has finished and no history was added since,
 * the day is the same, and none of its forecast hours has expired. Every write to forecast hours
 * happens in the transaction that finishes a Fetch Run, and runs are never deleted, so the count of
 * finished runs changes whenever the forecast does, even when two runs overlap and finish out of
 * order. The history backfill finishes no run, so history has its own key: rows are only ever
 * appended, so the last rowid changes with every write. The trend's days move only with the day.
 */
export function cacheHolds(
	cached: DashboardCache | undefined,
	probe: Omit<DashboardCache, 'expiresAt' | 'dashboard'> & { now: Date }
): cached is DashboardCache {
	return (
		cached !== undefined &&
		cached.finishedRuns === probe.finishedRuns &&
		cached.lastHistoryRow === probe.lastHistoryRow &&
		cached.today === probe.today &&
		cached.forecastDays === probe.forecastDays &&
		(cached.expiresAt === null || probe.now.getTime() <= cached.expiresAt.getTime())
	);
}

const cache = new WeakMap<Db, DashboardCache>();

/**
 * The page's view model, from the latest Forecast Set, with `forecastDays` days after today.
 * Computed again only when cacheHolds fails.
 */
export function loadDashboard(db: Db, now: () => Date, forecastDays: number): Dashboard {
	// One read transaction, so every statement sees the same committed state: the fetch job may
	// commit between two statements, and its one transaction writes forecast and history together.
	// The count that keys the cache is read in it too, so the key always matches the data it keys.
	return db.transaction((tx) => {
		const probe = {
			finishedRuns: finishedRunCount(tx),
			lastHistoryRow: lastHistoryRow(tx),
			today: dateBkk(now()),
			forecastDays,
			now: now()
		};
		const cached = cache.get(db);
		if (cacheHolds(cached, probe)) return cached.dashboard;

		const forecastSet = latestForecastSet(tx, now);
		const dashboard = computeDashboard(tx, probe.today, forecastDays, forecastSet);
		cache.set(db, {
			finishedRuns: probe.finishedRuns,
			lastHistoryRow: probe.lastHistoryRow,
			today: probe.today,
			forecastDays,
			expiresAt: forecastSet?.expiresAt ?? null,
			dashboard
		});
		return dashboard;
	});
}

function finishedRunCount(db: Reader): number {
	const [{ finished }] = db
		.select({ finished: count() })
		.from(fetchRun)
		.where(isNotNull(fetchRun.status))
		.all();
	return finished;
}

function lastHistoryRow(db: Reader): number | null {
	const [{ last }] = db
		.select({ last: sql<number | null>`max(rowid)` })
		.from(historyHour)
		.all();
	return last;
}

/**
 * The Fetch Run that recorded its status last. An older attempt may finish after a newer one, and
 * its writes are then the latest data, so this goes by finish time, not by id.
 */
function latestFinishedRunId(db: Reader): number | null {
	const [row] = db
		.select({ id: fetchRun.id })
		.from(fetchRun)
		.where(isNotNull(fetchRun.status))
		.orderBy(desc(fetchRun.finishedAt), desc(fetchRun.id))
		.limit(1)
		.all();
	return row?.id ?? null;
}

/**
 * A Point's day has a value only when it holds every one of these hours, 10:00 to 18:00
 * Asia/Bangkok: the hottest hours are among them, so a day that lacks one could read too low.
 */
const MIDDAY_HOURS: ReadonlySet<number> = new Set([10, 11, 12, 13, 14, 15, 16, 17, 18]);

type PointDay = { dailyMaxHeatIndex: number; maxTempC: number };

function computeDashboard(
	db: Reader,
	today: string,
	forecastDays: number,
	forecastSet: ForecastSet | null
): Dashboard {
	const dates = Array.from({ length: 1 + forecastDays }, (_, offset) => addDays(today, offset));
	const pointDays = forecastSet
		? forecastDailyMax(db, forecastSet, dates)
		: new Map<string, Map<string, PointDay>>();
	const trendDates = Array.from({ length: TREND_DAYS }, (_, i) => addDays(today, i - TREND_DAYS));
	const historyDays = historyDailyMax(db, trendDates);
	const [todayDays, ...forecastProvinceDays] = dates.map((date) =>
		provinceDays(pointDays.get(date) ?? new Map<string, PointDay>())
	);
	const provincesToday = provinces.map((province, index): ProvinceToday => ({
		provCode: province.prov_code,
		name: province.prov_th,
		reading: todayDays[index] && provinceReading(todayDays[index])
	}));
	return {
		today,
		fetchedAt: forecastSet?.fetchedAt ?? null,
		forecastSet,
		latestFinishedRunId: latestFinishedRunId(db),
		provinces: provincesToday,
		dangerousProvinces: dangerousProvinces(provincesToday),
		national: { date: today, reading: nationalReading(todayDays) },
		forecast: forecastProvinceDays.map((days, index) => ({
			date: dates[index + 1],
			reading: nationalReading(days)
		})),
		trend: trendDates.map((date) => ({
			date,
			reading: trendReading(provinceDays(historyDays.get(date) ?? new Map()))
		})),
		missingProvinces: provincesToday.filter((province) => province.reading === null).length,
		fetchFailedBanner: forecastSet === null
	};
}

function dangerousProvinces(
	provincesToday: ProvinceToday[]
): Record<DangerousRiskLevel, DangerousProvince[]> {
	const at = (level: DangerousRiskLevel) =>
		provincesToday
			.flatMap(({ provCode, name, reading }) =>
				reading?.riskLevel === level
					? [{ provCode, name, provinceHeatIndex: reading.provinceHeatIndex }]
					: []
			)
			.sort((a, b) => b.provinceHeatIndex - a.provinceHeatIndex);
	return Object.fromEntries(dangerousRiskLevels.map((level) => [level, at(level)])) as Record<
		DangerousRiskLevel,
		DangerousProvince[]
	>;
}

/** The day at each Province's Point, in the order of `provinces`, or null when it has no value. */
function provinceDays(pointDays: Map<string, PointDay>): (PointDay | null)[] {
	return provinces.map(({ point }) => pointDays.get(point.dist_code) ?? null);
}

function provinceReading(day: PointDay): ProvinceReading {
	const provinceHeatIndex = roundHeatIndex(day.dailyMaxHeatIndex);
	return {
		provinceHeatIndex,
		riskLevel: riskLevel(provinceHeatIndex),
		maxTempC: day.maxTempC
	};
}

/**
 * A trend day's reading: the national values over the Provinces with a reading that day, or
 * null when more than MAX_MISSING_PROVINCES lack one, so a day fetched for only part of the country
 * leaves a gap instead of a mean that cannot be compared with the other days.
 */
function trendReading(days: (PointDay | null)[]): NationalReading | null {
	const missing = days.filter((day) => day === null).length;
	return missing > MAX_MISSING_PROVINCES ? null : nationalReading(days);
}

/** The National Heat Index averages the unrounded Province Heat Indexes, then rounds. */
function nationalReading(days: (PointDay | null)[]): NationalReading | null {
	const read = days.filter((day): day is PointDay => day !== null);
	if (read.length === 0) return null;
	const mean = (value: (day: PointDay) => number) =>
		read.reduce((sum, day) => sum + value(day), 0) / read.length;
	const nationalHeatIndex = roundHeatIndex(mean((day) => day.dailyMaxHeatIndex));
	return {
		nationalHeatIndex,
		riskLevel: riskLevel(nationalHeatIndex),
		maxTempC: roundTenth(mean((day) => day.maxTempC))
	};
}

type Reader = Pick<Db, 'select'>;

/** Each Point's Daily Max Heat Index and highest temperature, per day of `dates`, in the set. */
function forecastDailyMax(
	db: Reader,
	forecastSet: ForecastSet,
	dates: string[]
): Map<string, Map<string, PointDay>> {
	return dailyMaxByPoint(
		db
			.select(hourColumns(forecastHour))
			.from(forecastHour)
			.where(
				and(
					eq(forecastHour.scheduledSlot, forecastSet.scheduledSlot),
					inArray(forecastHour.dateBkk, dates)
				)
			)
			.all()
	);
}

/** The same per day of `dates`, from recorded history. */
function historyDailyMax(db: Reader, dates: string[]): Map<string, Map<string, PointDay>> {
	return dailyMaxByPoint(
		db
			.select(hourColumns(historyHour))
			.from(historyHour)
			.where(inArray(historyHour.dateBkk, dates))
			.all()
	);
}

function hourColumns(table: typeof forecastHour | typeof historyHour) {
	return {
		pointId: table.pointId,
		timeEpoch: table.timeEpoch,
		dateBkk: table.dateBkk,
		tempC: table.tempC,
		humidity: table.humidity
	};
}

type HourRow = {
	pointId: string;
	timeEpoch: number;
	dateBkk: string;
	tempC: number;
	humidity: number;
};

/** Each day's Points that hold all of MIDDAY_HOURS, with the highest values over every hour held. */
function dailyMaxByPoint(hours: HourRow[]): Map<string, Map<string, PointDay>> {
	// Every Point shares the same few instants, and reading the wall clock for each row is slow.
	const hourAt = new Map(
		Array.from(new Set(hours.map((row) => row.timeEpoch)), (epoch) => [
			epoch,
			hourBkk(new Date(epoch * 1000))
		])
	);
	const byDate = new Map<string, Map<string, PointDay>>();
	for (const [date, dayRows] of Map.groupBy(hours, (row) => row.dateBkk)) {
		const byPoint = new Map<string, PointDay>();
		for (const [pointId, rows] of Map.groupBy(dayRows, (row) => row.pointId)) {
			const held = new Set(rows.map((row) => hourAt.get(row.timeEpoch)));
			if (!MIDDAY_HOURS.isSubsetOf(held)) continue;
			byPoint.set(pointId, {
				dailyMaxHeatIndex: Math.max(...rows.map((row) => heatIndexC(row.tempC, row.humidity))),
				maxTempC: Math.max(...rows.map((row) => row.tempC))
			});
		}
		byDate.set(date, byPoint);
	}
	return byDate;
}
