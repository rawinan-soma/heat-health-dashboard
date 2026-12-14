import type { Db } from './lib/server/db/client.ts';

declare global {
	namespace App {
		interface Locals {
			db: Db;
			now: () => Date;
			/** Forecast days after today, from FORECAST_DAYS. */
			forecastDays: number;
		}
	}
}

export {};
