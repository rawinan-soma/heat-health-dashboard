CREATE TABLE `hourly_fetch_run` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scheduled_slot` integer NOT NULL,
	`attempt` integer NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`status` text,
	`slot_points` integer DEFAULT 0 NOT NULL,
	`fetched_points` integer DEFAULT 0 NOT NULL,
	`error` text,
	CONSTRAINT "hourly_fetch_run_status" CHECK("hourly_fetch_run"."status" IS NULL OR "hourly_fetch_run"."status" IN ('ok', 'partial', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hourly_fetch_run_slot_attempt` ON `hourly_fetch_run` (`scheduled_slot`,`attempt`);--> statement-breakpoint
CREATE TABLE `point_fetch` (
	`point_id` text PRIMARY KEY NOT NULL,
	`scheduled_slot` integer NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `point_hour` (
	`point_id` text NOT NULL,
	`time_epoch` integer NOT NULL,
	`date_bkk` text NOT NULL,
	`temp_c` real NOT NULL,
	`humidity` real NOT NULL,
	PRIMARY KEY(`point_id`, `time_epoch`)
);
--> statement-breakpoint
CREATE INDEX `point_hour_date_bkk` ON `point_hour` (`date_bkk`);