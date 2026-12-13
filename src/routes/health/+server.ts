import { json } from '@sveltejs/kit';
import { latestForecastSet } from '../../lib/server/forecast-set.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const forecastSet = latestForecastSet(locals.db, () => new Date());
	if (!forecastSet) return json({ status: 'no-forecast' }, { status: 503 });
	return json({ status: 'ok', fetchedAt: forecastSet.fetchedAt.toISOString() });
};
