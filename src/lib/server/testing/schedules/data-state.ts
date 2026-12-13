import { heatIndexC, riskLevel, roundHeatIndex } from '../../../heat-index.ts';
import { points, provinces } from '../../../reference/index.ts';
import type { Dashboard } from '../../dashboard.ts';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { openDb, type Db } from '../../db/client.ts';
import * as schema from '../../db/schema.ts';
import { DAY, HOUR } from './units.ts';
import type { Health } from '../../health.ts';

/**
 * The rules of #14 and #18 for what the page and /health show, written from the tickets and not
 * from dashboard.ts: they read the rows straight from SQLite and share no code with the read model
 * except the Heat Index formula and the reference data.
 */

const TTL = DAY;

type Row = {
	point_id: string;
	date_bkk: string;
	fetched_at: number;
	scheduled_slot: number;
	temp_c: number;
	humidity: number;
};

let migrated: Buffer | undefined;

/**
 * An in-memory database with the app's migrations applied, copied from one migrated template, or
 * a copy of `from` (a serialized database).
 */
export function freshDb(from?: Buffer): Db {
	if (!migrated) {
		const template = openDb(':memory:');
		migrated = template.$client.serialize();
		template.$client.close();
	}
	return drizzle(new Database(from ?? migrated), { schema });
}

/** The Asia/Bangkok day of an instant. Thailand keeps UTC+7 all year. */
export const bangkokDay = (ms: number) => new Date(ms + 7 * HOUR).toISOString().slice(0, 10);

/**
 * What the page must show at `now` for the rows in `db`. `graceMs` lets a set show that much past
 * its expiry: only the check of the known sub-second finding passes it.
 */
export function expectedDashboard(db: Db, now: number, graceMs = 0): Dashboard {
	const rows = db.$client
		.prepare(
			'SELECT point_id, date_bkk, fetched_at, scheduled_slot, temp_c, humidity FROM forecast_hour'
		)
		.all() as Row[];
	// A Forecast Set is one Scheduled Slot's rows. It is as old as its oldest fetch and may be
	// shown until that fetch is exactly 24 hours old.
	const oldest = new Map<number, number>();
	for (const row of rows) {
		oldest.set(
			row.scheduled_slot,
			Math.min(oldest.get(row.scheduled_slot) ?? Infinity, row.fetched_at)
		);
	}
	const showable = [...oldest].filter(([, fetched]) => now <= fetched * 1000 + TTL + graceMs);
	const shown = showable.sort(([a], [b]) => b - a)[0];
	const today = bangkokDay(now);

	const todayRows = shown
		? rows.filter((r) => r.scheduled_slot === shown[0] && r.date_bkk === today)
		: [];
	const provincesToday = provinces.map((province) => {
		const ids = new Set(province.points.map((p) => p.dist_code));
		const hours = todayRows.filter((r) => ids.has(r.point_id));
		if (hours.length === 0)
			return { provCode: province.prov_code, name: province.prov_th, reading: null };
		const byPoint = new Map<string, { hi: number; temp: number }>();
		for (const h of hours) {
			const seen = byPoint.get(h.point_id);
			byPoint.set(h.point_id, {
				hi: Math.max(seen?.hi ?? -Infinity, heatIndexC(h.temp_c, h.humidity)),
				temp: Math.max(seen?.temp ?? -Infinity, h.temp_c)
			});
		}
		const hottest = [...byPoint.values()].reduce((a, b) => (b.hi > a.hi ? b : a));
		const provinceHeatIndex = roundHeatIndex(hottest.hi);
		return {
			provCode: province.prov_code,
			name: province.prov_th,
			reading: {
				provinceHeatIndex,
				riskLevel: riskLevel(provinceHeatIndex),
				maxTempC: hottest.temp
			}
		};
	});
	return {
		today,
		fetchedAt: shown ? new Date(shown[1] * 1000) : null,
		provinces: provincesToday,
		missingProvinces: provincesToday.filter((p) => p.reading === null).length,
		fetchFailedBanner: !shown
	};
}

/** What /health must answer for that page at `now`: 503 with no set, a set over 13 hours old, or
 * more than 10 Provinces without a reading. */
export function expectedHealth(dashboard: Dashboard, now: number): Health {
	const problems: Health['body']['problems'] = [];
	if (!dashboard.fetchedAt) problems.push('no-forecast');
	else if (now - dashboard.fetchedAt.getTime() > 13 * HOUR) problems.push('stale');
	if (dashboard.missingProvinces > 10) problems.push('missing-provinces');
	return {
		httpStatus: problems.length ? 503 : 200,
		body: {
			status: problems.length ? 'unavailable' : 'ok',
			problems,
			fetchedAt: dashboard.fetchedAt?.toISOString() ?? null,
			missingProvinces: dashboard.missingProvinces
		}
	};
}

/** A Forecast Set to seed: which Points it holds and when they were fetched. */
export type SetSeed = {
	slot: number;
	/** Fetch time of each Point in epoch milliseconds, on a whole second as SQLite keeps it. */
	fetchedAt: (pointIndex: number) => number | null;
	/** Humidity of the set, so two sets never give the same reading. */
	humidity: number;
};

/** 12:00 Asia/Bangkok on the slot's day and the `days - 1` days after it, in epoch ms. */
export function noons(slot: number, days: number): number[] {
	const first = Date.parse(`${bangkokDay(slot)}T12:00:00+07:00`);
	return Array.from({ length: days }, (_, day) => first + day * DAY);
}

/** The temperature every seeded or faked forecast gives a Point, so Provinces differ. */
export const pointTempC = (pointIndex: number) => 30 + (pointIndex % 11);

/** Rows for a set: each Point gets 12:00 Asia/Bangkok on the slot's day and the next two. */
export function setRows(seed: SetSeed) {
	return points.flatMap((point, index) => {
		const fetched = seed.fetchedAt(index);
		if (fetched === null) return [];
		return noons(seed.slot, 3).map((time) => {
			return {
				point_id: point.dist_code,
				time_epoch: time / 1000,
				date_bkk: bangkokDay(time),
				fetched_at: fetched / 1000,
				scheduled_slot: seed.slot / 1000,
				temp_c: pointTempC(index),
				humidity: seed.humidity,
				heatindex_c: 0
			};
		});
	});
}

/**
 * Writes the sets and a finished Fetch Run for each in one transaction. With `finishedAt` it also
 * deletes the sets expired at that instant first, as the transaction that finishes an attempt does.
 */
export function writeSets(db: Db, seeds: SetSeed[], finishedAt?: number) {
	const sqlite = db.$client;
	const hour = sqlite.prepare(
		'INSERT OR IGNORE INTO forecast_hour (point_id, time_epoch, date_bkk, fetched_at, scheduled_slot, temp_c, humidity, heatindex_c) VALUES (@point_id, @time_epoch, @date_bkk, @fetched_at, @scheduled_slot, @temp_c, @humidity, @heatindex_c)'
	);
	const run = sqlite.prepare(
		"INSERT INTO fetch_run (scheduled_slot, attempt, started_at, finished_at, status) VALUES (?, 1, ?, ?, 'partial')"
	);
	sqlite.transaction(() => {
		if (finishedAt !== undefined) {
			sqlite
				.prepare(
					'DELETE FROM forecast_hour WHERE scheduled_slot IN (SELECT scheduled_slot FROM forecast_hour GROUP BY scheduled_slot HAVING min(fetched_at) * 1000 + ? < ?)'
				)
				.run(TTL, finishedAt);
		}
		for (const seed of seeds) {
			const rows = setRows(seed);
			for (const row of rows) hour.run(row);
			const started = Math.min(...rows.map((r) => r.fetched_at), seed.slot / 1000);
			run.run(seed.slot / 1000, started, started);
		}
	})();
}
