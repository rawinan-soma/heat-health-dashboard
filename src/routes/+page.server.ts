import { loadDashboard } from '../lib/server/dashboard.ts';
import { imageOnShow } from '../lib/server/dashboard-image.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const dashboard = loadDashboard(locals.db, locals.now, locals.forecastDays);
	return { ...dashboard, image: imageOnShow(dashboard, locals.imageDir, locals.now()) };
};
