# Backend Schema Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Awaiting a decision (OQ-05) |
| **Database** | SQLite, one file in a Docker volume. It is opened in WAL mode with a `busy_timeout` and accessed through `drizzle-orm` on better-sqlite3 (TD-02, TD-03). It has no schema name, because SQLite has one schema per file. |
| **Version** | 0.7 |
| **Date** | 2026-12-29 |
| **Status** | Draft |
| **Derived from** | [SRS](srs.en.md) v0.9 and [TRD](trd.en.md) v0.10, both Draft. The repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft. Other sources are [`GLOSSARY.md`](../../GLOSSARY.md), ADRs [0001](../adr/0001-compute-heat-index-with-nws.md), [0002](../adr/0002-one-attempt-per-slot-by-lease.md), [0006](../adr/0006-hourly-tmd-forecast-merged-into-a-current-forecast.md) and [0008](../adr/0008-day-after-tomorrow-from-weatherapi.md), and issues [#9](https://github.com/rawinan-soma/heat-health-dashboard/issues/9), [#60](https://github.com/rawinan-soma/heat-health-dashboard/issues/60), [#64](https://github.com/rawinan-soma/heat-health-dashboard/issues/64), [#68](https://github.com/rawinan-soma/heat-health-dashboard/issues/68) and [#87](https://github.com/rawinan-soma/heat-health-dashboard/issues/87). |

> This document owns the whole data model, which is the ER diagram, tables, columns, relationships, enums, access, retention and migration. Privacy and retention requirements come from SRS §5.3 and §5.4, and this document only shows how the data structure meets them.

Issues #60 and #64 decide the three TMD tables, what one row is, how a newer value replaces an older one, and that nothing is deleted. ADR 0006 gives the reasons. #87 and ADR 0008 decide the two WeatherAPI tables. #9 decides that no table stores computed values or reference data, and `weatherapi_point_day` is the one exception (§2). The columns, types, keys and indexes below are those of `src/lib/server/db/schema.ts`, which is the source of truth. SRS §6.4 is the only open-question register. This document raised OQ-40 to OQ-44, and they are answered there.

## 1. ER diagram

The database holds one hourly weather value for each Point and hour, the last successful fetch of each Point, and a log of fetch attempts. Each table has one job.

- `point_hour` holds the hours. Those from today on are the Current Forecast, and those of past days are History, which is kept without limit (FR-03, FR-04).
- `point_fetch` holds one row per Point, and the row dates that Point's forecast (FR-05).
- `hourly_fetch_run` holds one row per attempt, which is a Fetch Run (FR-06).
- `weatherapi_point_day` holds the values of the day after tomorrow, one row per Point (#87; ADR 0008).
- `weatherapi_fetch_run` holds the attempts to fetch those values from WeatherAPI (#87; ADR 0008).

The two WeatherAPI tables have no link to the TMD tables, and there are no foreign keys (#9). Every row of `point_hour`, `point_fetch` and `weatherapi_point_day` names its Point by `point_id`, which equals `dist_code` in the Point reference file in the repository (TD-14). The Points a slot has are the `point_fetch` rows with its `scheduled_slot`. The diagram shows the Point reference data as an external entity, because it is no table.

![ER diagram](diagrams/er.png)

*The source of this diagram is [`diagrams/er.drawio`](diagrams/er.drawio).*

## 2. Naming conventions and standards

- Table names use `snake_case` in the singular and say what one row is. The names are `point_hour`, `point_fetch`, `hourly_fetch_run` (#64), `weatherapi_point_day` and `weatherapi_fetch_run` (#87). Column names are `snake_case` too. Code uses the drizzle camelCase field names for the same columns.
- The Point tables have natural primary keys. The key is `(point_id, time_epoch)` for `point_hour`, and `point_id` for `point_fetch` and `weatherapi_point_day`. The tables `hourly_fetch_run` and `weatherapi_fetch_run` have an integer row id, and each has a unique index on `(scheduled_slot, attempt)`.
- No standard columns are repeated on every table. No source asks for `created_at`, `updated_at`, `created_by` or soft delete. `point_fetch.fetched_at` and `hourly_fetch_run.started_at` record when the data came and when an attempt began.
- An hour is stored as `time_epoch`, an integer in Unix seconds, together with `date_bkk`, its calendar date in Asia/Bangkok as `YYYY-MM-DD` text. The fetch job works out `date_bkk` from the timezone database when it writes the row. No code may use a fixed +7 offset (#9; NFR-15). The other time columns (`fetched_at`, `scheduled_slot`, `started_at`, `finished_at`) are integers in Unix milliseconds, so that the rules on 24 hours, five minutes and the lease hold to the instant (#64).
- Points and Provinces are not in the database. They live in `src/lib/reference/` in the repository, built from `data/thai_mueang_and_bkk_khet_coordinates.csv`, and the database refers to a Point only by `point_id` = `dist_code` (#9, #14; TD-14). The only enumerated column is `status` of the two run tables, which is stored as text and constrained to its three values (§6).
- No column stores a computed Heat Index, Daily Max Heat Index, Province Heat Index, National Heat Index or Risk Level, with one exception. `weatherapi_point_day` stores the Daily Max Heat Index and the highest temperature that the fetch job worked out from WeatherAPI's hours. The hours themselves are not stored, so a row means a complete day (#87). The web server computes everything else on read (#9; FR-27; TD-05).

## 3. Table catalogue

The row counts below are worked out and nobody has measured them. They assume 77 Points (A6), 24 hours a day, 24 slots a day and at most 3 attempts a slot (FR-01, FR-02).

| Table | Description | Personal data | Approximate rows / growth | Used by FR |
|---|---|---|---|---|
| `point_hour` | It holds one hourly value per Point and hour. The hours from today on are the Current Forecast, and those of past days are History. Nothing is deleted, so a past day keeps every hour it has, even with fewer than 24 | No | It grows by 1,848 rows a day (77 Points × 24 hours), about 0.7 million a year. Retention is reviewed when the database file exceeds 1 GB (NFR-11) | FR-01, FR-03, FR-04, FR-07 to FR-12, FR-14 to FR-18, FR-24, FR-27 |
| `point_fetch` | It holds each Point's last successful fetch | No | It has 77 rows | FR-02, FR-05, FR-12, FR-22, FR-24, FR-27 |
| `hourly_fetch_run` | It holds one row per fetch attempt, with the slot, attempt number, times, status, Point counts and error | No | It grows by 24 to 72 rows a day (24 slots × 1 to 3 attempts), about 8,800 to 26,300 a year, and is kept without limit | FR-02, FR-06, FR-21, FR-24, FR-27 |
| `weatherapi_point_day` | It holds the day after tomorrow at each Point, from WeatherAPI. The values are the highest Heat Index and temperature of a day with every hour from 10:00 to 18:00 | No | It has at most 77 rows, because each fetch job deletes the rows older than 24 hours | FR-01, FR-08, FR-12, FR-16, FR-27 |
| `weatherapi_fetch_run` | It holds one row per WeatherAPI attempt, with the columns of `hourly_fetch_run` and the number of requests | No | It grows by at most 72 rows a day, and by none without a key | FR-01, FR-06, FR-27 |

## 4. Table details

Types are SQLite storage classes. Sensitivity is "General" for every column, because the tables hold public weather data and fetch metadata only (SRS §5.3). One attempt writes its values, the fetch times and its own result in one transaction (FR-01).

### `point_hour`

This table holds the hourly values of each Point (FR-04). A fetch replaces each hour it brings and leaves every other row as it was, so a forecast that starts in the afternoon keeps the morning of today (ADR 0006). The page reads eight dates at a time through the index on `date_bkk`. That read takes 7.6 ms on a year of rows, against 61 ms for a scan (#65).

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| point_id | TEXT | No | | PK part | General | The Point, as its `dist_code` in the reference file (TD-14). Not a foreign key |
| time_epoch | INTEGER | No | | PK part | General | The instant of the hour, in Unix seconds |
| date_bkk | TEXT | No | | Indexed (`point_hour_date_bkk`) | General | Asia/Bangkok calendar date of `time_epoch`, as `YYYY-MM-DD`, worked out from the timezone database at write time (NFR-15). Days for the Daily Max Heat Index are grouped on it. A day counts only with every hour from 10:00 to 18:00, except tomorrow when it is a Partial Day (FR-08) |
| temp_c | REAL | No | | | General | Air temperature in °C, TMD's `tc`. Input to the Heat Index (FR-07) |
| humidity | REAL | No | | | General | Relative humidity in %, TMD's `rh`. Input to the Heat Index (FR-07) |

- The table has no check constraints. Before anything is written, the TMD client refuses an answer with a wrong shape, an hour without a valid time or an hour outside the requested days (#61). It leaves out an hour whose temperature or humidity is not a number (#81) or is outside −50 to 60 °C or 0 to 100 % (#89). The WeatherAPI client leaves out such hours by the same check (#87). The database itself checks no range.
- An hour that TMD did not send has no row. Both values are NOT NULL, so an hour with only one of them cannot be stored.
- The table does not store any heat index from a provider (ADR 0001), or the value that a newer fetch replaced.

### `point_fetch`

This table holds each Point's last successful fetch. It dates the Point's forecast (FR-05) and tells a retry which Points the slot lacks (FR-02).

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| point_id | TEXT | No | | PK | General | The Point, as its `dist_code` |
| scheduled_slot | INTEGER | No | | | General | The slot of that fetch, in Unix milliseconds. The rows of one slot are the Points that slot has |
| fetched_at | INTEGER | No | | | General | When the Point's last request was answered, in Unix milliseconds. The Point's forecast expires 24 hours later (FR-12) |

### `hourly_fetch_run`

This table holds one row per attempt and is kept without limit (#9, #64; FR-06). The page takes the Data Time from it, and the page's cache looks up the newest finished row (FR-21, FR-27). The unfinished row of a slot is the lease that keeps a second attempt out (ADR 0002). The operator reads the table as the fetch log (NFR-12). Errors for single Points are not stored here, because the job prints them to stdout, which the systemd journal collects (#9).

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| id | INTEGER | No | Next row id | PK, `AUTOINCREMENT` | General | Attempt id |
| scheduled_slot | INTEGER | No | | Unique with `attempt` | General | The slot: the top of an Asia/Bangkok hour, in Unix milliseconds |
| attempt | INTEGER | No | | Unique with `scheduled_slot` | General | 1 to 3 within the slot (FR-02) |
| started_at | INTEGER | No | | | General | When the attempt started, in Unix milliseconds |
| finished_at | INTEGER | Yes | | | General | When it stored its result. Empty while the attempt runs, and for good when the job stopped before the end (TD-19) |
| status | TEXT | Yes | | CHECK `hourly_fetch_run_status` (§6) | General | The slot after the attempt: `ok`, `partial` or `failed`. Empty like `finished_at` |
| slot_points | INTEGER | No | 0 | | General | The Points the slot has after the attempt, over all its attempts. The Data Time is the latest slot with at least 67 (FR-21) |
| fetched_points | INTEGER | No | 0 | | General | The Points this attempt stored |
| error | TEXT | Yes | | | General | Why the attempt stopped, or its first failure. Never holds the token (NFR-05; TRD §8) |

- The table has the primary key on `id` and the index `hourly_fetch_run_slot_attempt`, which is unique on `(scheduled_slot, attempt)`.
- A check constraint keeps `status` to NULL or one of the three values. The fetch job enforces the limit of 3 attempts, and the database does not.
- The table has no request count. It counts Points and leaves out the requests to TMD (OQ-39).

### `weatherapi_point_day`

This table holds the day after tomorrow at each Point, from WeatherAPI (#87; ADR 0008). A row exists only for a day whose answer held every hour from 10:00 to 18:00, so an incomplete day cannot be stored. Each success replaces the Point's row. The page shows it only while `date_bkk` is the day after tomorrow and at most 24 hours after `fetched_at`. Every fetch job starts by deleting the rows older than 24 hours. The values never enter `point_hour`.

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| point_id | TEXT | No | | PK | General | The Point, as its `dist_code` |
| date_bkk | TEXT | No | | | General | The Asia/Bangkok date the values are for, as `YYYY-MM-DD` |
| daily_max_heat_index | REAL | No | | | General | The highest NWS Heat Index in °C over every hour the answer holds of that day, from `temp_c` and `humidity`, not rounded (FR-07, FR-08) |
| max_temp_c | REAL | No | | | General | The highest `temp_c` of the same hours, in °C, not rounded |
| scheduled_slot | INTEGER | No | | | General | The slot of the fetch, in Unix milliseconds |
| fetched_at | INTEGER | No | | | General | When WeatherAPI answered, in Unix milliseconds. The row expires 24 hours later (FR-12) |

### `weatherapi_fetch_run`

This table holds one row per attempt of the WeatherAPI job. It has the columns of `hourly_fetch_run` with the same meaning, for WeatherAPI, and one more. It never sets the Data Time, and `/health` does not read it. The page's cache looks up its newest finished row (FR-27).

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| (the columns of `hourly_fetch_run`) | | | | Unique on `(scheduled_slot, attempt)` | General | As above. `error` never holds the key or a URL |
| requests | INTEGER | No | | | General | The requests the attempt may send, written when it starts, and those it did send once it ends. A killed attempt keeps the first number. The requests of a slot's attempts never add up to more than 134 (NFR-04) |

## 5. Relationships

There are no foreign keys. Issue #9 decides "no tables and no foreign keys" for the reference data. The links below are logical, because the code joins on them and the database does not enforce them.

| From table | To table | Type | FK | On delete |
|---|---|---|---|---|
| `point_fetch` | `hourly_fetch_run` | N:N on `scheduled_slot` (one slot has 1 to 3 attempts and up to 77 Points) | None. The link is logical, by equal `scheduled_slot` values (#64) | Not applicable, because nothing is deleted |
| `point_hour` | `point_fetch` | N:1 on `point_id` | None. The `fetched_at` of the Point decides whether its hours of today and tomorrow may be shown (FR-12) | Not applicable, because nothing is deleted |
| `point_hour`, `point_fetch`, `weatherapi_point_day` | Point reference file (not a table) | N:1, 1:1 and 1:1 | None. The link is `point_id` = `dist_code` (#9; TD-14) | Not applicable, because the reference data is a file in the repository |

If a Point is removed from the reference file in a later image, its rows stay with a `point_id` that the file no longer lists. The read model and the fetch job use only the Points in the file (#62).

## 6. Enums and lookups

| Name | Allowed values | Meaning |
|---|---|---|
| `hourly_fetch_run.status` | `ok`, `partial`, `failed`, or NULL | The value describes the slot after the attempt (#64; glossary, Fetch Run). With `ok` the slot has every Point. With `partial` it has some, and a Point it lacks keeps its earlier values until they expire (FR-12). With `failed` it has none. NULL means that the attempt runs, or that the job stopped before the end (TD-19) |
| `weatherapi_fetch_run.status` | The same values | The meaning is the same, for the Points of the slot in `weatherapi_point_day` (#87) |
| `hourly_fetch_run.attempt` | `1`, `2`, `3` | The value 1 is the first try of a slot, and 2 and 3 are the retries (FR-02) |
| Scheduled slot | Every hour on the hour, Asia/Bangkok | These are the times stored in `scheduled_slot` (#67; TD-08). Each is stored as an instant |
| Point (`point_id`) | The 77 `dist_code` values of `src/lib/reference/points.json`, built from `data/thai_mueang_and_bkk_khet_coordinates.csv` | The lookup is in the repository and not in the database (TD-14). The reference-data test checks it (NFR-20) |

The values below are computed and never stored. The App Flow shows them, but no column holds them, so they need no enum here. The table lists them so that the App Flow can be checked against the same spelling.

| Name | Values | Source |
|---|---|---|
| Risk Level | `เฝ้าระวัง` (27.0 to 32.9), `เตือนภัย` (33.0 to 41.9), `อันตราย` (42.0 to 51.9), `อันตรายมาก` (≥ 52.0) | Glossary; FR-10 |
| Label below every Risk Level | `ปกติ` (Province Heat Index below 27.0, shown in pale blue) | #1, #112; FR-10 |
| Label for no data | `ไม่มีข้อมูล` (no Province Heat Index) | #9; FR-09, FR-12 |

## 7. Data access and privacy

SQLite has no users, roles or row-level security. Access is decided by who can open the database file. Those are the two Compose services, which mount the volume, and the operator, who has a shell on the host. The public user classes never reach the database directly. They read only what the `web` service renders.

| Role (SRS §2.3) | Table | Permission (R/W/D) | Row-level condition | Meets |
|---|---|---|---|---|
| General public | `point_hour`, `point_fetch`, `hourly_fetch_run` | None directly. They read computed values through the page (`GET /`) | Not applicable. The page shows only Points that have not expired (FR-12), the trend of past days (FR-17) and the Data Time (FR-21). It never shows the fetch log | NFR-07 |
| Public health staff | `point_hour`, `point_fetch`, `hourly_fetch_run` | None directly. They use the same page as the general public (X3) | Not applicable | NFR-07 |
| System operator | All tables | R, W, D through a shell on the host, outside the application | None | NFR-10, NFR-11, NFR-12 |
| `web` service (a system process, not a user class) | All five tables | R. It also runs migrations at start (§8) | None | FR-24, FR-27, NFR-19 |
| `fetch` service (a system process, not a user class) | All five tables | R, W, and D on `weatherapi_point_day` only. It also runs migrations at start (§8) | It deletes the rows of `weatherapi_point_day` older than 24 hours | FR-01 to FR-06, NFR-12, NFR-19 (#64, #67, #87) |
| UptimeRobot (system actor) | All tables | None directly. It reads `/health`, which reads the Data Time's age and the number of Provinces with no data | Not applicable | FR-24, NFR-09 |

| Topic | Implementation in the database | Meets |
|---|---|---|
| Personal data | No column holds data about a person. The tables hold weather values, Point codes and fetch metadata. There is no login and no user table (X3; SRS §5.3). Visitor analytics is awaiting a decision (OQ-23), and would need a new one before any table is added | SRS §5.3 |
| Encryption | The file is not encrypted at rest, because it holds only public weather data. No network access to the database exists, because both services open the file on a local volume (TD-02). The TMD token and the WeatherAPI key are never written to any column, which includes `error` of both run tables | NFR-05, NFR-07 |
| Retention | Nothing deletes a row of the TMD tables. `weatherapi_point_day` is different, because WeatherAPI's terms allow a forecast to be kept for at most 24 hours. Every fetch job therefore deletes its older rows, even with no key set (#87). The hours of past days and the fetch log are kept without limit, and this is reviewed when the database file exceeds 1 GB (NFR-11). Expiry after 24 hours hides a TMD forecast and does not delete it (FR-05, FR-12) | FR-03, FR-05, NFR-11 |
| Audit | `hourly_fetch_run` records every fetch attempt with slot, attempt number, times, status, Point counts and error. Errors of single Points go to the systemd journal and to no table (#9) | NFR-12 |
| Backup | The file is copied nightly at 02:00 with `sqlite3 .backup` into a backup volume inside the LXC, which vzdump includes (TD-16). The copy holds no row of the two WeatherAPI tables. The backup deletes them from the copy and then runs `VACUUM`, because deleted values otherwise stay in the file's free pages (#87). The vzdump snapshot also holds the live database, and so WeatherAPI values (ADR 0008). The volume keeps the copies of 30 days, and the runbook has the restore test | NFR-10 |
| Concurrent access | WAL mode and a `busy_timeout` of 5 seconds keep the `web` reader and the `fetch` writer from blocking each other. The page reads all its tables in one read transaction (#65) | NFR-19 |

## 8. Migration

The tool is drizzle-kit, which generates SQL migrations from the drizzle schema in `src/lib/server/db/schema.ts` into `drizzle/` (TD-03; #14, #15). `openDb` applies the pending ones in one transaction that takes the write lock first, so `web` and `fetch` can start together.

The following rules apply to every migration.

- Both the `web` service and the `fetch` job apply pending migrations when they start (#9, #14; NFR-19).
- A migration only adds. It drops or renames no table or column that the previous image still uses, so an old `fetch` run and a new `web` can share the file during a deploy (#9; NFR-19; TD-03).
- The one exception needs the owner's decision in an issue, a backup kept outside the nightly rotation and runbook steps for the way back (NFR-19). `0003_drop_weatherapi` is the only migration that used it. It drops the three tables of the first weather provider, because the owner asked for nothing of it to stay (#60, #68). The way back is that backup with the old image (runbook section 8).
- Migrations cannot be reversed, because there are no down migrations and no staging environment (TRD §9). Each migration is reviewed, and a test migrates a database of the version before and compares the rows of the tables that stay (NFR-19).
- Changing a column that holds History (`point_hour`) needs a human decision first. TMD gives no past days, so History cannot be fetched again (C2).
- The migration `weatherapi_point_day` (#87) only adds. It creates the two WeatherAPI tables and touches no TMD table.

No legacy data was migrated. The values of the first provider were not carried over, because they had another source and another error (#60).

## 9. Schema change history

| Version | Date | Migration | Change | Author |
|---|---|---|---|---|
| 0.7 | 2026-12-29 | None (document only) | One writing style for the whole set. §1 lists the job of each table, and §8 separates the tool, the rules and the legacy data. Visitor analytics is marked as awaiting a decision. No table, column or rule changed | Claude, for the repository owner |
| 0.6 | 2026-12-23 | `weatherapi_point_day` | Added `weatherapi_point_day` and `weatherapi_fetch_run` for the day after tomorrow from WeatherAPI (#87; ADR 0008). No TMD table or row changes. The backup leaves the rows of both out | Craftman for the repository owner |
| 0.5 | 2026-12-17 | `0003_drop_weatherapi` | Dropped `forecast_hour`, `history_hour` and `fetch_run`, the tables of the first provider (#68). Rows of the three TMD tables stay as they were. The document describes only these three, and the migration rule of §8 names the exception | Craftman for the repository owner |
| 0.4 | 2026-12-17 | None (document only) | The page and `/health` read the three TMD tables and no old one (#65) | Craftman for the repository owner |
| 0.3 | 2026-12-17 | `0002_hourly_forecast` | Added `point_hour`, `point_fetch` and `hourly_fetch_run` for the hourly TMD fetch (#64). No old table or row changes | Craftman for the repository owner |
| 0.2 | 2026-12-14 | None (document only) | Replaced the provisional open-question IDs with OQ-40 to OQ-44 of SRS §6.4. The 24-hour expiry in §1 and §3 now leaves the reference time open (OQ-31), as §4 and §7 do. PR #25 moved to head dc60591, which adds a CHECK constraint on `status` (§4). | Document-writer (AI agent) for the repository owner |
| 0.1 | 2026-12-13 | `0000_init` in PR #25 (not merged, head 4ca9a5a) | Initial tables `forecast_hour`, `history_hour` and `fetch_run`, as decided in #9 and #14 | Document-writer (AI agent) for the repository owner; migration by Craftman in PR #25 |
