import { desc, eq, gte, inArray, isNotNull } from 'drizzle-orm';
import {
	riskLevel,
	roundHeatIndex,
	roundTenth,
	type RiskLevel,
	type RoundedHeatIndex
} from '../heat-index.ts';
import { points, provinces } from '../reference/index.ts';
import { regionOf, regions, type Region } from '../reference/regions.ts';
import { addDays, dateBkk, hourBkk } from './bangkok-time.ts';
import type { Db } from './db/client.ts';
import {
	hourlyFetchRun,
	pointFetch,
	pointHour,
	weatherapiFetchRun,
	weatherapiPointDay
} from './db/schema.ts';
import { MAX_MISSING_PROVINCES } from './health.ts';
import {
	highsOf,
	LAST_MIDDAY_HOUR,
	MIDDAY_HOURS,
	POINT_TTL_MS,
	type DayHighs
} from './point-day.ts';

/**
 * Today's values of a Province. A Province whose Point lacks any of MIDDAY_HOURS today has no
 * reading.
 */
export type ProvinceReading = {
	provinceHeatIndex: RoundedHeatIndex;
	/** null below 27.0 °C: the Province is normal. */
	riskLevel: RiskLevel | null;
	/** The highest temperature today at the Province's Point, rounded to one decimal place. */
	maxTempC: number;
};

export type ProvinceToday = {
	provCode: string;
	name: string;
	reading: ProvinceReading | null;
};

/** A Province in the Province Ranking, which holds only Provinces with a reading. */
export type RankedProvince = ProvinceToday & { reading: ProvinceReading };

/** Today's Region Heat Index, over the Region's Provinces with a reading. */
export type RegionReading = {
	regionHeatIndex: RoundedHeatIndex;
	/** null below 27.0 °C. */
	riskLevel: RiskLevel | null;
};

/** A Region with fewer than half of its Provinces with a reading has none itself. */
export type RegionToday = { region: Region; name: string; reading: RegionReading | null };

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
	/**
	 * Set only when a Province in the mean is a Partial Day: the earliest Covered Until among them,
	 * so the value may yet rise. Only tomorrow can have Partial Days.
	 */
	coveredUntil?: number;
};

/**
 * A day's national values, or null when no Province has a reading that day. Today and tomorrow take
 * them from the Current Forecast of unexpired Points, the trend from History.
 */
export type NationalDay = { date: string; reading: NationalReading | null };

/** A day after today, with the provider its values come from, whether or not it has any. */
export type ForecastDay = NationalDay & { source: 'tmd' | 'weatherapi' };

/** The trend shows this many days before today. */
export const TREND_DAYS = 5;

/**
 * The forecast day, counted from today, that comes from WeatherAPI alone (ADR 0008): TMD's forecast
 * usually ends before that day's afternoon. TMD never fills it, even with every hour.
 */
const WEATHERAPI_DAY = 2;

/** A Scheduled Slot sets the Data Time when it fetched at least this many of the 77 Points. */
const MIN_DATA_TIME_POINTS = 67;

export type Dashboard = {
	/** The Asia/Bangkok day the page shows, YYYY-MM-DD. */
	today: string;
	/**
	 * The latest Scheduled Slot that fetched at least MIN_DATA_TIME_POINTS, or null before any did.
	 * It says when data was last fetched, so it stays after every Point has expired.
	 */
	dataTime: Date | null;
	/**
	 * When the first value of a Point today or in the Outlook, from TMD or WeatherAPI, expires, or null
	 * when there is none. A Dashboard Image may be offered until then.
	 */
	firstExpiry: Date | null;
	/**
	 * The latest Fetch Run with a status, read with the rest of the page, or null before any run
	 * finished. A Dashboard Image is ready only while it shows this run.
	 */
	latestRun: { id: number; scheduledSlot: Date } | null;
	provinces: ProvinceToday[];
	/**
	 * The Province Ranking: today's Provinces with a reading, hottest first, Provinces with the same
	 * Province Heat Index in the order of `provinces`.
	 */
	ranking: RankedProvince[];
	/** How many Provinces are at each level today. With `missingProvinces` they add up to all 77. */
	levelCounts: Record<RiskLevel | 'normal', number>;
	/** The six Regions, in the order of `regions` in the reference data. */
	regions: RegionToday[];
	national: NationalDay;
	/** The configured number of days after today, in order. */
	forecast: ForecastDay[];
	/**
	 * The TREND_DAYS days before today, oldest first, from History whatever the age of its Points. A
	 * day on which more than MAX_MISSING_PROVINCES Provinces lack a reading has none itself.
	 */
	trend: NationalDay[];
	/** How many Provinces have no reading today. */
	missingProvinces: number;
	/**
	 * The page warns that fetching failed only when every Point has expired at TMD. Unexpired Points
	 * whose days lack hours show no data, without it.
	 */
	fetchFailedBanner: boolean;
};

/** What a Dashboard was computed from, and the last instant at which it still holds. */
type DashboardCache = {
	latestRunId: number | null;
	/** Null too when the page shows no day from WeatherAPI. */
	latestWeatherApiRunId: number | null;
	today: string;
	forecastDays: number;
	/**
	 * When the next unexpired Point, with or without a value, or the next WeatherAPI value on the page
	 * expires; null when there is none.
	 */
	holdsUntil: Date | null;
	dashboard: Dashboard;
};

/**
 * A cached Dashboard holds while no Fetch Run of either provider has finished, the day is the same
 * and no value has expired since. Every value is written in the transaction that finishes a Fetch
 * Run, and the runs of a provider finish in the order of their ids: an attempt stores nothing once
 * another may start.
 */
function cacheHolds(
	cached: DashboardCache | undefined,
	probe: Omit<DashboardCache, 'holdsUntil' | 'dashboard'>,
	now: Date
): cached is DashboardCache {
	return (
		cached !== undefined &&
		cached.latestRunId === probe.latestRunId &&
		cached.latestWeatherApiRunId === probe.latestWeatherApiRunId &&
		cached.today === probe.today &&
		cached.forecastDays === probe.forecastDays &&
		(cached.holdsUntil === null || now <= cached.holdsUntil)
	);
}

const cache = new WeakMap<Db, DashboardCache>();

/**
 * The page's view model, with `forecastDays` days after today. Computed again only when cacheHolds
 * fails.
 */
export function loadDashboard(db: Db, clock: () => Date, forecastDays: number): Dashboard {
	// One read transaction, so every statement sees the same committed state, the cache's key too:
	// the fetch job may commit between two statements.
	return db.transaction((tx) => {
		const now = clock();
		const latestRun = latestFinishedRun(tx);
		const showsWeatherApi = forecastDays >= WEATHERAPI_DAY;
		const probe = {
			latestRunId: latestRun?.id ?? null,
			latestWeatherApiRunId: showsWeatherApi ? latestWeatherApiRunId(tx) : null,
			today: dateBkk(now),
			forecastDays
		};
		const cached = cache.get(db);
		if (cacheHolds(cached, probe, now)) return cached.dashboard;

		const expiries = unexpiredPoints(tx, now);
		const weatherApi = showsWeatherApi
			? weatherApiDay(tx, addDays(probe.today, WEATHERAPI_DAY), now)
			: null;
		const dashboard: Dashboard = {
			today: probe.today,
			dataTime: latestDataTime(tx),
			latestRun,
			...forecastAndTrend(tx, probe.today, forecastDays, expiries, weatherApi),
			fetchFailedBanner: expiries.size === 0
		};
		const holdsUntil = earliest([...expiries.values(), ...expiriesOf(weatherApi?.values() ?? [])]);
		cache.set(db, { ...probe, holdsUntil, dashboard });
		return dashboard;
	});
}

function latestFinishedRun(db: Reader): Dashboard['latestRun'] {
	const [run] = db
		.select({ id: hourlyFetchRun.id, scheduledSlot: hourlyFetchRun.scheduledSlot })
		.from(hourlyFetchRun)
		.where(isNotNull(hourlyFetchRun.status))
		.orderBy(desc(hourlyFetchRun.id))
		.limit(1)
		.all();
	return run ?? null;
}

function latestWeatherApiRunId(db: Reader): number | null {
	const [run] = db
		.select({ id: weatherapiFetchRun.id })
		.from(weatherapiFetchRun)
		.where(isNotNull(weatherapiFetchRun.status))
		.orderBy(desc(weatherapiFetchRun.id))
		.limit(1)
		.all();
	return run?.id ?? null;
}

function latestDataTime(db: Reader): Date | null {
	const [run] = db
		.select({ scheduledSlot: hourlyFetchRun.scheduledSlot })
		.from(hourlyFetchRun)
		.where(gte(hourlyFetchRun.slotPoints, MIN_DATA_TIME_POINTS))
		.orderBy(desc(hourlyFetchRun.scheduledSlot))
		.limit(1)
		.all();
	return run?.scheduledSlot ?? null;
}

/** When each unexpired Point expires, by Point. An expired Point is not in it. */
type Expiries = ReadonlyMap<string, Date>;

function unexpiredPoints(db: Reader, now: Date): Expiries {
	const fetches = db
		.select()
		.from(pointFetch)
		.where(
			inArray(
				pointFetch.pointId,
				points.map((point) => point.dist_code)
			)
		)
		.all();
	return new Map(
		fetches
			.map((fetch) => [fetch.pointId, new Date(fetch.fetchedAt.getTime() + POINT_TTL_MS)] as const)
			.filter(([, expiry]) => now <= expiry)
	);
}

/** The unexpired WeatherAPI values of one day by Point, each with when it expires. */
type WeatherApiDay = ReadonlyMap<string, PointDay & { expiry: Date }>;

function weatherApiDay(db: Reader, date: string, now: Date): WeatherApiDay {
	const rows = db
		.select()
		.from(weatherapiPointDay)
		.where(eq(weatherapiPointDay.dateBkk, date))
		.all();
	return new Map(
		rows
			.map(({ pointId, dailyMaxHeatIndex, maxTempC, fetchedAt }) => {
				const expiry = new Date(fetchedAt.getTime() + POINT_TTL_MS);
				return [pointId, { dailyMaxHeatIndex, maxTempC, coveredUntil: null, expiry }] as const;
			})
			.filter(([, { expiry }]) => now <= expiry)
	);
}

const expiriesOf = (days: Iterable<{ expiry: Date }>) => Array.from(days, ({ expiry }) => expiry);

function earliest(instants: Iterable<Date>): Date | null {
	const times = Array.from(instants, (instant) => instant.getTime());
	return times.length ? new Date(Math.min(...times)) : null;
}

type PointDay = DayHighs & {
	/** The last hour held, Asia/Bangkok, when the day is a Partial Day; null when it is complete. */
	coveredUntil: number | null;
};

/**
 * Whether a Point's day, from the Bangkok hours it holds, has a value, and how far it is covered.
 * A day that lacks a midday hour has none, unless `partialAllowed` and the forecast simply stops
 * before 18:00: a Partial Day (ADR 0007). With an hour missing in between, the label would hide
 * the gap, so that day has none either.
 */
function dayCoverage(
	held: ReadonlySet<number>,
	partialAllowed: boolean
): Pick<PointDay, 'coveredUntil'> | null {
	if (MIDDAY_HOURS.isSubsetOf(held)) return { coveredUntil: null };
	const first = Math.min(...held);
	const last = Math.max(...held);
	const gapless = held.size === last - first + 1;
	return partialAllowed && last < LAST_MIDDAY_HOUR && gapless ? { coveredUntil: last } : null;
}

function forecastAndTrend(
	db: Reader,
	today: string,
	forecastDays: number,
	expiries: Expiries,
	/** Null when the page shows no day from WeatherAPI. */
	weatherApi: WeatherApiDay | null
) {
	const trendDates = Array.from({ length: TREND_DAYS }, (_, i) => addDays(today, i - TREND_DAYS));
	const shownDates = Array.from({ length: 1 + forecastDays }, (_, i) => addDays(today, i));
	const tmdDates = shownDates.slice(0, WEATHERAPI_DAY);
	const pointDays = dailyMaxByPoint(db, [...trendDates, ...tmdDates], new Set(tmdDates.slice(1)));
	const historyOn = (date: string) =>
		provinces.map(({ point }) => pointDays.get(date)?.get(point.dist_code) ?? null);
	const forecastOn = (date: string) =>
		historyOn(date).map((day, i) => (expiries.has(provinces[i].point.dist_code) ? day : null));

	const [todayDays, ...tmdLaterDays] = tmdDates.map(forecastOn);
	const weatherApiDays =
		weatherApi && provinces.map(({ point }) => weatherApi.get(point.dist_code) ?? null);
	const laterDays = [
		...tmdLaterDays.map((days) => ({ days, source: 'tmd' as const })),
		...(weatherApiDays ? [{ days: weatherApiDays, source: 'weatherapi' as const }] : [])
	];
	const provincesToday = provinces.map((province, index): ProvinceToday => ({
		provCode: province.prov_code,
		name: province.prov_th,
		reading: todayDays[index] && provinceReading(todayDays[index])
	}));
	const ranking = provincesToday
		.filter((province): province is RankedProvince => province.reading !== null)
		.sort((a, b) => b.reading.provinceHeatIndex - a.reading.provinceHeatIndex);
	const withTmdValue = provinces.filter((_, i) =>
		[todayDays, ...tmdLaterDays].some((days) => days[i])
	);
	return {
		firstExpiry: earliest([
			...withTmdValue.map(({ point }) => expiries.get(point.dist_code)!),
			...expiriesOf((weatherApiDays ?? []).filter((day) => day !== null))
		]),
		provinces: provincesToday,
		ranking,
		levelCounts: levelCounts(ranking),
		regions: regions.map(({ region, name }) => ({
			region,
			name,
			reading: regionReading(
				todayDays.filter((_, i) => regionOf.get(provinces[i].prov_code) === region)
			)
		})),
		national: { date: today, reading: nationalReading(todayDays) },
		forecast: laterDays.map(({ days, source }, index) => ({
			date: shownDates[index + 1],
			reading: nationalReading(days),
			source
		})),
		trend: trendDates.map((date) => ({ date, reading: trendReading(historyOn(date)) })),
		missingProvinces: todayDays.filter((day) => day === null).length
	};
}

function levelCounts(ranking: RankedProvince[]): Dashboard['levelCounts'] {
	const counts = { 'extreme-danger': 0, danger: 0, warning: 0, watch: 0, normal: 0 };
	for (const { reading } of ranking) counts[reading.riskLevel ?? 'normal']++;
	return counts;
}

function provinceReading(day: PointDay): ProvinceReading {
	const provinceHeatIndex = roundHeatIndex(day.dailyMaxHeatIndex);
	return {
		provinceHeatIndex,
		riskLevel: riskLevel(provinceHeatIndex),
		maxTempC: roundTenth(day.maxTempC)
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

const withReading = (days: (PointDay | null)[]) => days.filter((day) => day !== null);

const mean = (days: PointDay[], value: (day: PointDay) => number) =>
	days.reduce((sum, day) => sum + value(day), 0) / days.length;

/** The National and Region Heat Indexes average the unrounded Province Heat Indexes, then round. */
const meanHeatIndex = (days: PointDay[]) =>
	roundHeatIndex(mean(days, (day) => day.dailyMaxHeatIndex));

function regionReading(days: (PointDay | null)[]): RegionReading | null {
	const read = withReading(days);
	if (read.length * 2 < days.length) return null;
	const regionHeatIndex = meanHeatIndex(read);
	return { regionHeatIndex, riskLevel: riskLevel(regionHeatIndex) };
}

function nationalReading(days: (PointDay | null)[]): NationalReading | null {
	const read = withReading(days);
	if (read.length === 0) return null;
	const nationalHeatIndex = meanHeatIndex(read);
	const coveredUntils = read.flatMap((day) => day.coveredUntil ?? []);
	return {
		nationalHeatIndex,
		riskLevel: riskLevel(nationalHeatIndex),
		maxTempC: roundTenth(mean(read, (day) => day.maxTempC)),
		...(coveredUntils.length > 0 && { coveredUntil: Math.min(...coveredUntils) })
	};
}

type Reader = Pick<Db, 'select'>;

/**
 * Each day's Points with a value by dayCoverage, Partial Days allowed on `partialDates` alone, with
 * the highest values over every hour held. point_hour keeps every past hour, so this reads `dates`
 * alone, through its index on date_bkk.
 */
function dailyMaxByPoint(
	db: Reader,
	dates: string[],
	partialDates: ReadonlySet<string>
): Map<string, Map<string, PointDay>> {
	const hours = db.select().from(pointHour).where(inArray(pointHour.dateBkk, dates)).all();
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
			const held = new Set(rows.map((row) => hourAt.get(row.timeEpoch)!));
			const coverage = dayCoverage(held, partialDates.has(date));
			if (!coverage) continue;
			byPoint.set(pointId, {
				...highsOf(rows),
				...coverage
			});
		}
		byDate.set(date, byPoint);
	}
	return byDate;
}
