import { loadDashboard } from '../lib/server/dashboard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) =>
	loadDashboard(locals.db, locals.now, locals.forecastDays);
