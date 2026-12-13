CREATE TABLE `fetch_run` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scheduled_slot` integer NOT NULL,
	`attempt` integer NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`status` text,
	`forecast_points` integer DEFAULT 0 NOT NULL,
	`history_points` integer DEFAULT 0 NOT NULL,
	`error` text,
	CONSTRAINT "fetch_run_status" CHECK("fetch_run"."status" IS NULL OR "fetch_run"."status" IN ('ok', 'partial', 'failed'))
);
--> statement-breakpoint
CREATE TABLE `forecast_hour` (
	`point_id` text NOT NULL,
	`time_epoch` integer NOT NULL,
	`date_bkk` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`scheduled_slot` integer NOT NULL,
	`temp_c` real NOT NULL,
	`humidity` real NOT NULL,
	`heatindex_c` real NOT NULL,
	PRIMARY KEY(`scheduled_slot`, `point_id`, `time_epoch`)
);
--> statement-breakpoint
CREATE INDEX `forecast_hour_fetched_at` ON `forecast_hour` (`fetched_at`);--> statement-breakpoint
CREATE TABLE `history_hour` (
	`point_id` text NOT NULL,
	`time_epoch` integer NOT NULL,
	`date_bkk` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`temp_c` real NOT NULL,
	`humidity` real NOT NULL,
	`heatindex_c` real NOT NULL,
	PRIMARY KEY(`point_id`, `time_epoch`)
);
--> statement-breakpoint
CREATE INDEX `history_hour_date_bkk` ON `history_hour` (`date_bkk`);