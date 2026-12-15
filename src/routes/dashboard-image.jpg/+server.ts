import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadDashboard } from '../../lib/server/dashboard.ts';
import { imageOnShow } from '../../lib/server/dashboard-image.ts';
import type { RequestHandler } from './$types';

/** Sends the Dashboard Image the job made, only while it is ready. It never makes one. */
export const GET: RequestHandler = async ({ locals }) => {
	const dashboard = loadDashboard(locals.db, locals.now, locals.forecastDays);
	const image = imageOnShow(dashboard, locals.imageDir, locals.now());
	// `ready` implies an image folder; the second test only tells TypeScript so.
	if (image.state !== 'ready' || !locals.imageDir) error(404, 'ภาพยังไม่พร้อม');
	let body: Buffer;
	try {
		body = await readFile(join(locals.imageDir, image.fileName));
	} catch {
		// The job replaced the image between reading its metadata and its file.
		error(404, 'ภาพยังไม่พร้อม');
	}
	return new Response(new Uint8Array(body), {
		headers: {
			'content-type': 'image/jpeg',
			'content-disposition': `attachment; filename="${image.fileName}"`,
			'cache-control': 'no-store'
		}
	});
};
