import type { Dashboard } from './dashboard.ts';

/** /health fails when the latest Forecast Set is older than this… */
export const MAX_SET_AGE_MS = 13 * 60 * 60 * 1000;
/**
 * …or when more Provinces than this have no reading today. A trend day with more Provinces than
 * this lacking history has no reading either (dashboard.ts).
 */
export const MAX_MISSING_PROVINCES = 10;

export type HealthProblem = 'no-forecast' | 'stale' | 'missing-provinces';

export type Health = {
	httpStatus: 200 | 503;
	body: {
		status: 'ok' | 'unavailable';
		problems: HealthProblem[];
		/** When the latest Forecast Set was fetched, or null when there is none to show. */
		fetchedAt: string | null;
		missingProvinces: number;
	};
};

/** What /health answers for the page's view model at `now`. */
export function healthOf(
	dashboard: Pick<Dashboard, 'fetchedAt' | 'missingProvinces'>,
	now: Date
): Health {
	const { fetchedAt, missingProvinces } = dashboard;
	const problems: HealthProblem[] = [];
	if (fetchedAt === null) problems.push('no-forecast');
	else if (now.getTime() - fetchedAt.getTime() > MAX_SET_AGE_MS) problems.push('stale');
	if (missingProvinces > MAX_MISSING_PROVINCES) problems.push('missing-provinces');
	return {
		httpStatus: problems.length ? 503 : 200,
		body: {
			status: problems.length ? 'unavailable' : 'ok',
			problems,
			fetchedAt: fetchedAt?.toISOString() ?? null,
			missingProvinces
		}
	};
}
