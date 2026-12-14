import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadDashboard } from '../../lib/server/dashboard.ts';
import { dashboardImageStatus, readImageMeta } from '../../lib/server/dashboard-image.ts';
import type { RequestHandler } from './$types';

/** Sends the Dashboard Image the job made, only while it is ready. It never makes one. */
export const GET: RequestHandler = async ({ locals }) => {
	const dashboard = loadDashboard(locals.db, locals.now, locals.forecastDays);
	const meta = readImageMeta(locals.imageDir);
	const status = dashboardImageStatus(
		meta,
		dashboard.latestFinishedRunId,
		dashboard.forecastSet,
		locals.now()
	);
	if (!status.ready || !meta || !locals.imageDir) error(404, 'ภาพยังไม่พร้อม');
	let body: Buffer;
	try {
		body = await readFile(join(locals.imageDir, meta.fileName));
	} catch {
		// The job replaced the image between reading its metadata and its file.
		error(404, 'ภาพยังไม่พร้อม');
	}
	return new Response(new Uint8Array(body), {
		headers: {
			'content-type': 'image/jpeg',
			'content-disposition': `attachment; filename="${status.fileName}"`,
			'cache-control': 'no-store'
		}
	});
};
