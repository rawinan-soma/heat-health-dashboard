import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { clockFromEnv } from './lib/server/clock.ts';
import { databasePath, openDb, type Db } from './lib/server/db/client.ts';
import { forecastDaysFromEnv } from './lib/server/forecast-days.ts';

let db: Db;
let now: () => Date;
let forecastDays: number;

export const init: ServerInit = () => {
	db = openDb(databasePath());
	now = clockFromEnv().now;
	forecastDays = forecastDaysFromEnv();
};

export const handle: Handle = ({ event, resolve }) => {
	event.locals.db = db;
	event.locals.now = now;
	event.locals.forecastDays = forecastDays;
	return resolve(event);
};
