import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

export const FETCH_RUN_STATUSES = ['ok', 'partial', 'failed'] as const;
export type FetchRunStatus = (typeof FETCH_RUN_STATUSES)[number];

/**
 * One value per Point and hour. The hours from today on are the Current Forecast and those of past
 * days are History: a fetch overwrites only the hours it brings, and nothing here is deleted.
 */
export const pointHour = sqliteTable(
	'point_hour',
	{
		pointId: text('point_id').notNull(),
		/** Unix seconds. */
		timeEpoch: integer('time_epoch').notNull(),
		dateBkk: text('date_bkk').notNull(),
		tempC: real('temp_c').notNull(),
		humidity: real('humidity').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.pointId, t.timeEpoch] }),
		index('point_hour_date_bkk').on(t.dateBkk)
	]
);

/**
 * Each Point's last successful fetch, which its forecast's 24 hours count from. The Points a
 * Scheduled Slot has are the rows that name it. Times here and in `hourly_fetch_run` are in
 * milliseconds, so that the rules on 24 hours, five minutes and the lease hold to the instant.
 */
export const pointFetch = sqliteTable('point_fetch', {
	pointId: text('point_id').primaryKey(),
	scheduledSlot: integer('scheduled_slot', { mode: 'timestamp_ms' }).notNull(),
	fetchedAt: integer('fetched_at', { mode: 'timestamp_ms' }).notNull()
});

/**
 * One Fetch Run of an hourly Scheduled Slot. The job writes the row when the attempt starts and sets
 * `status` when it ends, so a null status means the attempt is running or was killed. `status` and
 * `slotPoints` describe the slot after the attempt, `fetchedPoints` the attempt itself.
 */
export const hourlyFetchRun = sqliteTable(
	'hourly_fetch_run',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		scheduledSlot: integer('scheduled_slot', { mode: 'timestamp_ms' }).notNull(),
		attempt: integer('attempt').notNull(),
		startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
		finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
		status: text('status', { enum: FETCH_RUN_STATUSES }),
		slotPoints: integer('slot_points').notNull().default(0),
		fetchedPoints: integer('fetched_points').notNull().default(0),
		error: text('error')
	},
	(t) => [
		uniqueIndex('hourly_fetch_run_slot_attempt').on(t.scheduledSlot, t.attempt),
		check(
			'hourly_fetch_run_status',
			sql`${t.status} IS NULL OR ${t.status} IN ('ok', 'partial', 'failed')`
		)
	]
);

/**
 * What WeatherAPI gives for the day after tomorrow, one row per Point that each success replaces. A
 * row exists only for a day that held every hour from 10:00 to 18:00. WeatherAPI's terms allow a
 * forecast to be kept for 24 hours, so these values stay out of point_hour, History and the backups,
 * and each fetch job deletes the older ones. The values are the highest of the day, unrounded.
 */
export const weatherapiPointDay = sqliteTable('weatherapi_point_day', {
	pointId: text('point_id').primaryKey(),
	dateBkk: text('date_bkk').notNull(),
	dailyMaxHeatIndex: real('daily_max_heat_index').notNull(),
	maxTempC: real('max_temp_c').notNull(),
	scheduledSlot: integer('scheduled_slot', { mode: 'timestamp_ms' }).notNull(),
	fetchedAt: integer('fetched_at', { mode: 'timestamp_ms' }).notNull()
});

/** The attempts of the WeatherAPI job, as `hourly_fetch_run` has them for TMD. */
export const weatherapiFetchRun = sqliteTable(
	'weatherapi_fetch_run',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		scheduledSlot: integer('scheduled_slot', { mode: 'timestamp_ms' }).notNull(),
		attempt: integer('attempt').notNull(),
		startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
		finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
		status: text('status', { enum: FETCH_RUN_STATUSES }),
		slotPoints: integer('slot_points').notNull().default(0),
		fetchedPoints: integer('fetched_points').notNull().default(0),
		/**
		 * The requests that count toward the monthly quota: what the attempt may send while it runs, and
		 * what it sent once it ends, so a killed attempt keeps its whole share.
		 */
		requests: integer('requests').notNull(),
		error: text('error')
	},
	(t) => [
		uniqueIndex('weatherapi_fetch_run_slot_attempt').on(t.scheduledSlot, t.attempt),
		check(
			'weatherapi_fetch_run_status',
			sql`${t.status} IS NULL OR ${t.status} IN ('ok', 'partial', 'failed')`
		)
	]
);
