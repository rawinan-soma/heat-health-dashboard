import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { clockFromEnv } from './lib/server/clock.ts';
import { databasePath, openDb, type Db } from './lib/server/db/client.ts';

let db: Db;
let now: () => Date;

export const init: ServerInit = () => {
	db = openDb(databasePath());
	now = clockFromEnv().now;
};

export const handle: Handle = ({ event, resolve }) => {
	event.locals.db = db;
	event.locals.now = now;
	return resolve(event);
};
