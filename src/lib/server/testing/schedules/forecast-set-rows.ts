import { points } from '../../../reference/index.ts';
import type { Db } from '../../db/client.ts';
import { OLD_KHET } from '../old-khet.ts';
import { daysFrom, hourOn, hourShiftC, MIDDAY, pointTempC, usualHours } from './data-state.ts';
import { SECOND } from './units.ts';

/** A Forecast Set of the WeatherAPI job to seed, every Point of it fetched at `fetchedAt`. */
export type SetSeed = {
	slot: number;
	/** In epoch milliseconds, on a whole second as SQLite keeps it, or null for no Point. */
	fetchedAt: number | null;
	/** When the rows of the old khet were fetched; just before the Points unless given. */
	oldKhetAt?: number;
};

/** Writes the sets, each with rows of OLD_KHET and a finished Fetch Run, in one transaction. */
export function writeSets(db: Db, seeds: SetSeed[]) {
	const sqlite = db.$client;
	const hour = sqlite.prepare(
		'INSERT INTO forecast_hour (point_id, time_epoch, date_bkk, fetched_at, scheduled_slot, temp_c, humidity, heatindex_c) VALUES (?, ?, ?, ?, ?, ?, 50, 0)'
	);
	const run = sqlite.prepare(
		"INSERT INTO fetch_run (scheduled_slot, attempt, started_at, finished_at, status) VALUES (?, 1, ?, ?, 'partial')"
	);
	sqlite.transaction(() => {
		for (const { slot, fetchedAt, oldKhetAt } of seeds) {
			const khetAt = oldKhetAt ?? (fetchedAt ?? slot + 7 * SECOND) - 5 * SECOND;
			const write = (pointId: string, at: number, hours: readonly number[], tempC: number) => {
				daysFrom(slot, 3).forEach((date, day) => {
					for (const h of hours) {
						const temp = tempC + day + hourShiftC(h);
						hour.run(pointId, hourOn(date, h) / 1000, date, at / 1000, slot / 1000, temp);
					}
				});
			};
			if (fetchedAt !== null) {
				points.forEach((point, i) =>
					write(point.dist_code, fetchedAt, usualHours(i, 0), pointTempC(i))
				);
			}
			write(OLD_KHET, khetAt, MIDDAY, 50);
			const finished = Math.min(fetchedAt ?? slot, slot) / 1000;
			run.run(slot / 1000, finished, finished);
		}
	})();
}
