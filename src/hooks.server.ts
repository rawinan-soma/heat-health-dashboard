import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { clockFromEnv } from './lib/server/clock.ts';
import { imageDirFromEnv } from './lib/server/dashboard-image.ts';
import { databasePath, openDb, type Db } from './lib/server/db/client.ts';
import { forecastDaysFromEnv } from './lib/server/forecast-days.ts';

let db: Db;
let now: () => Date;
let forecastDays: number;
let imageDir: string | null;
let siteUrl: string | null;

export const init: ServerInit = () => {
	db = openDb(databasePath());
	now = clockFromEnv().now;
	forecastDays = forecastDaysFromEnv();
	imageDir = imageDirFromEnv();
	siteUrl = process.env.SITE_URL || null;
};

export const handle: Handle = ({ event, resolve }) => {
	event.locals.db = db;
	event.locals.now = now;
	event.locals.forecastDays = forecastDays;
	event.locals.imageDir = imageDir;
	event.locals.siteUrl = siteUrl;
	return resolve(event);
};
