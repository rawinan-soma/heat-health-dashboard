import { loadDashboard } from '../lib/server/dashboard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const until = Date.now() + 600;
	while (Date.now() < until);
	return loadDashboard(locals.db, locals.now, locals.forecastDays);
};
