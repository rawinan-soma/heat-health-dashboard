import type { Db } from './lib/server/db/client.ts';

declare global {
	namespace App {
		interface Locals {
			db: Db;
			now: () => Date;
			/** Forecast days after today, from FORECAST_DAYS. */
			forecastDays: number;
			/** The folder the `dashboard-image` job writes, from DASHBOARD_IMAGE_DIR, or null. */
			imageDir: string | null;
			/** The site's public address printed on the Dashboard Image, from SITE_URL, or null. */
			siteUrl: string | null;
		}
	}
}

export {};
