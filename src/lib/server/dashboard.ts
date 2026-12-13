import { and, desc, eq, inArray } from 'drizzle-orm';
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
import { fetchRun, forecastHour, SUCCESSFUL_FETCH_RUN } from './db/schema.ts';
import { latestForecastSet, type ForecastSet } from './forecast-set.ts';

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
	/** When the Forecast Set on show was fetched, or null when there is none to show. */
	fetchedAt: Date | null;
	provinces: ProvinceToday[];
};

const cache = new WeakMap<Db, { key: string; dashboard: Dashboard }>();

/**
 * The page's view model, from the latest Forecast Set. It is computed again only when a Fetch Run
 * finishes with data, the Forecast Set on show changes, or the Asia/Bangkok day changes.
 */
export function loadDashboard(db: Db, now: () => Date): Dashboard {
	const today = dateBkk(now());
	const forecastSet = latestForecastSet(db, now);
	const key = [
		latestSuccessfulRunId(db),
		forecastSet?.scheduledSlot.getTime(),
		forecastSet?.fetchedAt.getTime(),
		today
	].join('|');
	const cached = cache.get(db);
	if (cached?.key === key) return cached.dashboard;

	const dashboard = computeDashboard(db, today, forecastSet);
	cache.set(db, { key, dashboard });
	return dashboard;
}

function latestSuccessfulRunId(db: Db): number | null {
	const [row] = db
		.select({ id: fetchRun.id })
		.from(fetchRun)
		.where(inArray(fetchRun.status, SUCCESSFUL_FETCH_RUN))
		.orderBy(desc(fetchRun.id))
		.limit(1)
		.all();
	return row?.id ?? null;
}

type PointDay = { dailyMaxHeatIndex: number; maxTempC: number };

function computeDashboard(db: Db, today: string, forecastSet: ForecastSet | null): Dashboard {
	const pointDays = forecastSet ? dailyMaxByPoint(db, forecastSet, today) : new Map();
	return {
		today,
		fetchedAt: forecastSet?.fetchedAt ?? null,
		provinces: provinces.map((province) => {
			const days = province.points
				.map((point) => pointDays.get(point.dist_code))
				.filter((day): day is PointDay => day !== undefined);
			return {
				provCode: province.prov_code,
				name: province.prov_th,
				reading: days.length ? provinceReading(days) : null
			};
		})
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

function dailyMaxByPoint(db: Db, forecastSet: ForecastSet, day: string): Map<string, PointDay> {
	const hours = db
		.select({
			pointId: forecastHour.pointId,
			tempC: forecastHour.tempC,
			humidity: forecastHour.humidity
		})
		.from(forecastHour)
		.where(
			and(eq(forecastHour.scheduledSlot, forecastSet.scheduledSlot), eq(forecastHour.dateBkk, day))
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
