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

/** Forecast hours of one scheduled slot. Rows expire 24 hours after `fetchedAt` (WeatherAPI terms). */
export const forecastHour = sqliteTable(
	'forecast_hour',
	{
		pointId: text('point_id').notNull(),
		timeEpoch: integer('time_epoch').notNull(),
		dateBkk: text('date_bkk').notNull(),
		fetchedAt: integer('fetched_at', { mode: 'timestamp' }).notNull(),
		scheduledSlot: integer('scheduled_slot', { mode: 'timestamp' }).notNull(),
		tempC: real('temp_c').notNull(),
		humidity: real('humidity').notNull(),
		heatindexC: real('heatindex_c').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.scheduledSlot, t.pointId, t.timeEpoch] }),
		index('forecast_hour_fetched_at').on(t.fetchedAt)
	]
);

/** Recorded hours, appended once per (point, hour) and kept. */
export const historyHour = sqliteTable(
	'history_hour',
	{
		pointId: text('point_id').notNull(),
		timeEpoch: integer('time_epoch').notNull(),
		dateBkk: text('date_bkk').notNull(),
		fetchedAt: integer('fetched_at', { mode: 'timestamp' }).notNull(),
		tempC: real('temp_c').notNull(),
		humidity: real('humidity').notNull(),
		heatindexC: real('heatindex_c').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.pointId, t.timeEpoch] }),
		index('history_hour_date_bkk').on(t.dateBkk)
	]
);

export const FETCH_RUN_STATUSES = ['ok', 'partial', 'failed'] as const;
export type FetchRunStatus = (typeof FETCH_RUN_STATUSES)[number];

/**
 * One attempt of the fetch job for a scheduled slot. The job writes the row when the attempt starts
 * and sets `status` when it ends, so a null status means the attempt is still running or died
 * before it could record its result. `status` and `forecastPoints` describe the slot's Forecast
 * Set after the attempt (see attemptStatus in fetch/policy.ts); `fetchedPoints` counts what the
 * attempt itself got.
 */
export const fetchRun = sqliteTable(
	'fetch_run',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		scheduledSlot: integer('scheduled_slot', { mode: 'timestamp' }).notNull(),
		attempt: integer('attempt').notNull(),
		startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
		finishedAt: integer('finished_at', { mode: 'timestamp' }),
		status: text('status', { enum: FETCH_RUN_STATUSES }),
		forecastPoints: integer('forecast_points').notNull().default(0),
		/** The Points this attempt fetched itself. Added in 0001; older rows read 0. */
		fetchedPoints: integer('fetched_points').notNull().default(0),
		historyPoints: integer('history_points').notNull().default(0),
		error: text('error')
	},
	(t) => [
		check(
			'fetch_run_status',
			sql`${t.status} IS NULL OR ${t.status} IN ('ok', 'partial', 'failed')`
		)
	]
);

/**
 * One value per Point and hour. The hours from today on are the Current Forecast and those of past
 * days are History: a fetch overwrites only the hours it brings, and nothing here is deleted.
 */
export const pointHour = sqliteTable(
	'point_hour',
	{
		pointId: text('point_id').notNull(),
		/** Unix seconds, as in the tables above. */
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
 * Scheduled Slot has are the rows that name it. Times are in milliseconds, unlike the tables above,
 * so that the rules on 24 hours, five minutes and the lease hold to the instant.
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
