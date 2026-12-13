import { and, count, eq, gte, isNotNull } from 'drizzle-orm';
import {
	heatIndexC,
	riskLevel,
	roundHeatIndex,
	type RiskLevel,
	type RoundedHeatIndex
} from '../heat-index.ts';
import { provinces } from '../reference/index.ts';
import { dateBkk } from './bangkok-time.ts';
import type { Db } from './db/client.ts';
import { fetchRun, forecastHour } from './db/schema.ts';
import { forecastCutoff, latestForecastSet, type ForecastSet } from './forecast-set.ts';

/** Today's values of a Province. A Province with no forecast hour today has no reading. */
export type ProvinceReading = {
	provinceHeatIndex: RoundedHeatIndex;
	/** null below 27.0 °C: the Province is normal. */
	riskLevel: RiskLevel | null;
	/** The highest temperature today at the Point that gives the Province Heat Index. */
	maxTempC: number;
};

export type ProvinceToday = {
	provCode: string;
	name: string;
	reading: ProvinceReading | null;
};

export type Dashboard = {
	/** The Asia/Bangkok day the page shows, YYYY-MM-DD. */
	today: string;
	/**
	 * When the Forecast Set on show was fetched (its oldest hours that have not expired), or null
	 * when there is none to show.
	 */
	fetchedAt: Date | null;
	provinces: ProvinceToday[];
	/** How many Provinces have no reading today. */
	missingProvinces: number;
	/**
	 * The page warns that fetching failed only when no forecast that has not expired is left, so
	 * every Province is no data. A partial set shows its missing Provinces as no data, without it.
	 */
	fetchFailedBanner: boolean;
};

/**
 * A computed Dashboard and what it was computed from: how many Fetch Runs had finished, the day,
 * and when the oldest hours of its Forecast Set expire (null with no set).
 */
export type DashboardCache = {
	finishedRuns: number;
	today: string;
	expiresAt: Date | null;
	dashboard: Dashboard;
};

/**
 * A cached Dashboard still holds while no Fetch Run has finished since, the day is the same, and
 * none of its forecast hours has expired. Every write to forecast hours happens in the transaction
 * that finishes a Fetch Run, and runs are never deleted, so the count of finished runs changes
 * whenever the data does, even when two runs overlap and finish out of order.
 */
export function cacheHolds(
	cached: DashboardCache | undefined,
	probe: { finishedRuns: number; today: string; now: Date }
): cached is DashboardCache {
	return (
		cached !== undefined &&
		cached.finishedRuns === probe.finishedRuns &&
		cached.today === probe.today &&
		(cached.expiresAt === null || probe.now.getTime() <= cached.expiresAt.getTime())
	);
}

const cache = new WeakMap<Db, DashboardCache>();

/** The page's view model, from the latest Forecast Set, computed again only when cacheHolds fails. */
export function loadDashboard(db: Db, now: () => Date): Dashboard {
	const probe = { finishedRuns: finishedRunCount(db), today: dateBkk(now()), now: now() };
	const cached = cache.get(db);
	if (cacheHolds(cached, probe)) return cached.dashboard;

	const forecastSet = latestForecastSet(db, now);
	const dashboard = computeDashboard(db, probe.today, forecastSet, probe.now);
	cache.set(db, {
		finishedRuns: probe.finishedRuns,
		today: probe.today,
		expiresAt: forecastSet?.expiresAt ?? null,
		dashboard
	});
	return dashboard;
}

function finishedRunCount(db: Db): number {
	const [{ finished }] = db
		.select({ finished: count() })
		.from(fetchRun)
		.where(isNotNull(fetchRun.status))
		.all();
	return finished;
}

type PointDay = { dailyMaxHeatIndex: number; maxTempC: number };

function computeDashboard(
	db: Db,
	today: string,
	forecastSet: ForecastSet | null,
	now: Date
): Dashboard {
	const pointDays = forecastSet ? dailyMaxByPoint(db, forecastSet, today, now) : new Map();
	const provincesToday = provinces.map((province): ProvinceToday => {
		const days = province.points
			.map((point) => pointDays.get(point.dist_code))
			.filter((day): day is PointDay => day !== undefined);
		return {
			provCode: province.prov_code,
			name: province.prov_th,
			reading: days.length ? provinceReading(days) : null
		};
	});
	return {
		today,
		fetchedAt: forecastSet?.fetchedAt ?? null,
		provinces: provincesToday,
		missingProvinces: provincesToday.filter((province) => province.reading === null).length,
		fetchFailedBanner: forecastSet === null
	};
}

/**
 * The Province Heat Index is the highest Daily Max Heat Index of its Points (50 for Bangkok). The
 * temperature shown with it comes from that same Point, so Bangkok's tooltip never pairs one
 * khet's Heat Index with another khet's temperature.
 */
function provinceReading(days: PointDay[]): ProvinceReading {
	const hottest = days.reduce((a, b) => (b.dailyMaxHeatIndex > a.dailyMaxHeatIndex ? b : a));
	const provinceHeatIndex = roundHeatIndex(hottest.dailyMaxHeatIndex);
	return {
		provinceHeatIndex,
		riskLevel: riskLevel(provinceHeatIndex),
		maxTempC: hottest.maxTempC
	};
}

function dailyMaxByPoint(
	db: Db,
	forecastSet: ForecastSet,
	day: string,
	now: Date
): Map<string, PointDay> {
	const hours = db
		.select({
			pointId: forecastHour.pointId,
			tempC: forecastHour.tempC,
			humidity: forecastHour.humidity
		})
		.from(forecastHour)
		.where(
			and(
				eq(forecastHour.scheduledSlot, forecastSet.scheduledSlot),
				eq(forecastHour.dateBkk, day),
				gte(forecastHour.fetchedAt, forecastCutoff(now))
			)
		)
		.all();
	const byPoint = new Map<string, PointDay>();
	for (const hour of hours) {
		const heatIndex = heatIndexC(hour.tempC, hour.humidity);
		const seen = byPoint.get(hour.pointId);
		byPoint.set(hour.pointId, {
			dailyMaxHeatIndex: Math.max(seen?.dailyMaxHeatIndex ?? -Infinity, heatIndex),
			maxTempC: Math.max(seen?.maxTempC ?? -Infinity, hour.tempC)
		});
	}
	return byPoint;
}
