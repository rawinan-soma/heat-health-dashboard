import { json } from '@sveltejs/kit';
import { loadDashboard } from '../../lib/server/dashboard.ts';
import { healthOf } from '../../lib/server/health.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const { httpStatus, body } = healthOf(
		loadDashboard(locals.db, locals.now, locals.forecastDays),
		locals.now()
	);
	return json(body, { status: httpStatus });
};
