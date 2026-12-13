import type { Db } from './lib/server/db/client.ts';

declare global {
	namespace App {
		interface Locals {
			db: Db;
			now: () => Date;
		}
	}
}

export {};
