CREATE TABLE `weatherapi_fetch_run` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scheduled_slot` integer NOT NULL,
	`attempt` integer NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`status` text,
	`slot_points` integer DEFAULT 0 NOT NULL,
	`fetched_points` integer DEFAULT 0 NOT NULL,
	`requests` integer NOT NULL,
	`error` text,
	CONSTRAINT "weatherapi_fetch_run_status" CHECK("weatherapi_fetch_run"."status" IS NULL OR "weatherapi_fetch_run"."status" IN ('ok', 'partial', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weatherapi_fetch_run_slot_attempt` ON `weatherapi_fetch_run` (`scheduled_slot`,`attempt`);--> statement-breakpoint
CREATE TABLE `weatherapi_point_day` (
	`point_id` text PRIMARY KEY NOT NULL,
	`date_bkk` text NOT NULL,
	`daily_max_heat_index` real NOT NULL,
	`max_temp_c` real NOT NULL,
	`scheduled_slot` integer NOT NULL,
	`fetched_at` integer NOT NULL
);
