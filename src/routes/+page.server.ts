import { loadDashboard } from '../lib/server/dashboard.ts';
import { imageOnShow } from '../lib/server/dashboard-image.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const dashboard = loadDashboard(locals.db, locals.now, locals.forecastDays);
	// With no image folder set, the server makes no Dashboard Image at all, so the page shows no button.
	const image = locals.imageDir ? imageOnShow(dashboard, locals.imageDir, locals.now()) : null;
	return { ...dashboard, image };
};
