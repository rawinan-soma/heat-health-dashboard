import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text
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
/** The statuses of a Fetch Run that stored forecast hours. */
export const SUCCESSFUL_FETCH_RUN: FetchRunStatus[] = ['ok', 'partial'];

/**
 * One attempt of the fetch job for a scheduled slot. The job writes the row when the attempt starts
 * and sets `status` when it ends, so a null status means the attempt is still running or died
 * before it could record its result.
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
