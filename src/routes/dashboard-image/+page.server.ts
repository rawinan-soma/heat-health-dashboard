import { error } from '@sveltejs/kit';
import { loadDashboard } from '../../lib/server/dashboard.ts';
import type { PageServerLoad } from './$types';

/** The page the `dashboard-image` job photographs: server-rendered only, so no visitor state. */
export const csr = false;

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.siteUrl) error(500, 'SITE_URL is not set');
	return {
		...loadDashboard(locals.db, locals.now, locals.forecastDays),
		siteUrl: locals.siteUrl
	};
};
