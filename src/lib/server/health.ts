import type { Dashboard } from './dashboard.ts';

/** /health fails when the Data Time is older than this, or there is none… */
export const MAX_DATA_AGE_MS = 13 * 60 * 60 * 1000;
/**
 * …or when more Provinces than this have no reading today. A trend day on which more Provinces
 * than this lack a reading has none either (dashboard.ts).
 */
export const MAX_MISSING_PROVINCES = 10;

export type HealthProblem = 'no-forecast' | 'stale' | 'missing-provinces';

export type Health = {
	httpStatus: 200 | 503;
	body: {
		status: 'ok' | 'unavailable';
		problems: HealthProblem[];
		dataTime: string | null;
		missingProvinces: number;
	};
};

/** What /health answers for the page's view model at `now`. */
export function healthOf(
	dashboard: Pick<Dashboard, 'dataTime' | 'missingProvinces' | 'fetchFailedBanner'>,
	now: Date
): Health {
	const { dataTime, missingProvinces, fetchFailedBanner } = dashboard;
	const problems: HealthProblem[] = [];
	if (fetchFailedBanner) problems.push('no-forecast');
	else if (dataTime === null || now.getTime() - dataTime.getTime() > MAX_DATA_AGE_MS) {
		problems.push('stale');
	}
	if (missingProvinces > MAX_MISSING_PROVINCES) problems.push('missing-provinces');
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
