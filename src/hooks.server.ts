import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { databasePath, openDb, type Db } from './lib/server/db/client.ts';

let db: Db;

export const init: ServerInit = () => {
	db = openDb(databasePath());
};

export const handle: Handle = ({ event, resolve }) => {
	event.locals.db = db;
	return resolve(event);
};
