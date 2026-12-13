import { latestForecastSet } from '../lib/server/forecast-set.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const forecastSet = latestForecastSet(locals.db, () => new Date());
	return { fetchedAt: forecastSet?.fetchedAt.toISOString() ?? null };
};
