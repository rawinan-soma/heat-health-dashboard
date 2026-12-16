# Backend Schema Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Unknown (OQ-05) |
| **Database** | SQLite, one file in a Docker volume, opened in WAL mode with a `busy_timeout`, accessed through `drizzle-orm` on better-sqlite3 (TD-02, TD-03). No schema name: SQLite has one schema per file. |
| **Version** | 0.3 |
| **Date** | 2026-12-17 |
| **Status** | Draft |
| **Derived from** | [SRS](srs.en.md) v0.3 (Draft), [TRD](trd.en.md) v0.2 (Draft). The repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft. Also [`GLOSSARY.md`](../../GLOSSARY.md), [ADR 0001](../adr/0001-compute-heat-index-with-nws.md), the decisions in issues [#9](https://github.com/rawinan-soma/heat-health-dashboard/issues/9) and [#14](https://github.com/rawinan-soma/heat-health-dashboard/issues/14) (schema section), and tickets #15, #17, #18 and #20 |

> **This document owns the whole data model:** the ER diagram, tables, columns, relationships, enums, access, retention and migration. Privacy and retention requirements come from SRS §5.3 and §5.4; this document only shows how the data structure meets them.

**What is decided and what is not.** Issues #9 and #14 decide the three tables, their column names, the key of `history_hour`, the values of `fetch_run.status`, the retention of each table, and that no table stores computed values or reference data. They do not decide column types (except `time_epoch` as an integer and `date_bkk` as `YYYY-MM-DD`), nullability, the key of `forecast_hour`, indexes or units of the time columns. Craftman's open pull request [#25](https://github.com/rawinan-soma/heat-health-dashboard/pull/25) (walking skeleton for #15, head dc60591 on 2026-12-14, not merged) contains a drizzle schema and a first migration that fill these gaps. This document shows those values marked **"PR #25 (not merged)"**. They are evidence of intent, not decisions: each one stays open under OQ-40 to OQ-42 until the owner accepts them or PR #25 merges. OQ-40 to OQ-44 were raised by this document; SRS §6.4 is the only open-question register.

## 1. ER diagram

The database holds hourly weather for each Point and a log of fetch attempts. `forecast_hour` holds the hours of the current and recent forecast sets; each row belongs to one scheduled slot and expires after 24 hours; the time the age is measured from is open (FR-01, FR-05; OQ-31). `history_hour` holds yesterday's hours once they are complete, one row per Point and hour, kept without limit (FR-03). `fetch_run` holds one row per fetch attempt (FR-06). There are no foreign keys (#9). A forecast row and the attempts of its slot share the value of `scheduled_slot`, and every row names its Point by `point_id`, which equals `dist_code` in the Point reference file in the repository (TD-14). The diagram shows the Point reference data as an external entity, not a table.

![ER diagram](diagrams/er.png)

*Source: [`diagrams/er.drawio`](diagrams/er.drawio).*

## 2. Naming conventions and standards

- **Table names:** `snake_case`, singular, named for what one row is: `forecast_hour`, `history_hour`, `fetch_run` (#9, #14). Column names are `snake_case` too. Code uses the drizzle camelCase field names for the same columns (PR #25, not merged).
- **Primary key:** natural composite keys for the hourly tables, an integer row id for `fetch_run`. `history_hour` uses `(point_id, time_epoch)` (#9, #20). `forecast_hour` has no decided key; PR #25 (not merged) uses `(scheduled_slot, point_id, time_epoch)` (OQ-41). `fetch_run.id` is named in #9 and #14; PR #25 (not merged) makes it `INTEGER PRIMARY KEY AUTOINCREMENT`.
- **Standard columns on every table:** none. No source asks for `created_at`, `updated_at`, `created_by` or soft delete. `fetched_at` on the hourly tables and `started_at` on `fetch_run` record when a row was written (#9).
- **Time:** an hour is stored as `time_epoch`, an integer instant, together with `date_bkk`, its calendar date in Asia/Bangkok as `YYYY-MM-DD` text. The fetch job works out `date_bkk` from the timezone database when it writes the row. No code may use a fixed +7 offset (#9; NFR-15). The unit of `time_epoch` and the storage of the other time columns (`fetched_at`, `scheduled_slot`, `started_at`, `finished_at`) are not decided: PR #25 (not merged) stores all four as integers through drizzle's `timestamp` mode, which writes Unix seconds (OQ-40).
- **Reference codes:** Points and Provinces are not in the database. They live in a JSON or TS file in the repository built from `data/thai_mueang_and_bkk_khet_coordinates.csv`, and the database refers to a Point only by `point_id` = `dist_code` (#9, #14; TD-14). The only enumerated column is `fetch_run.status`, stored as text and constrained to its three values (§6).
- **Computed values:** no column stores a computed Heat Index, Daily Max Heat Index, Province Heat Index, National Heat Index or Risk Level. The web server computes them on read (#9; FR-27; TD-05).

## 3. Table catalogue

Row counts below are worked out from decided figures, not measured: 77 Points (A6), hourly data, today plus 2 forecast days (FR-25 default; TD-07), two slots a day and up to 4 attempts a slot (FR-01, FR-02). No built system exists to measure.

| Table | Description | Personal data | Approximate rows / growth | Used by FR |
|---|---|---|---|---|
| `forecast_hour` | Hourly forecast values of each Point, grouped into one set per scheduled slot. Deleted once older than 24 hours (reference time: OQ-31) | No | About 5,544 rows per complete set (77 Points × 24 hours × 3 days). Only sets under 24 hours old stay, so the table holds a few sets at most. No long-term growth | FR-01, FR-02, FR-04, FR-05, FR-07 to FR-12, FR-14 to FR-16, FR-21, FR-22, FR-24, FR-27 |
| `history_hour` | Hourly values of complete past days of each Point. Append-only, kept without limit | No | 1,848 rows per complete day (77 Points × 24 hours), about 0.7 million a year. Retention reviewed when the database file exceeds 1 GB (NFR-11) | FR-03, FR-04, FR-17 |
| `fetch_run` | One row per fetch attempt: slot, attempt number, times, status, Point counts, error | No | 2 to 8 rows a day (2 slots × 1 to 4 attempts), about 730 to 2,920 a year. Kept without limit | FR-02, FR-06, FR-12, FR-21, FR-24, FR-27 |
| `point_hour` | One hourly TMD value per Point and hour (#64). The hours from today on are the Current Forecast, those of past days History. Nothing is deleted: a past day keeps every hour it has, even with fewer than 24 | No | 1,848 rows a day (77 Points × 24 hours), about 0.7 million a year | FR-08, FR-09, FR-11, FR-12, FR-15 to FR-18 (#65) |
| `point_fetch` | Each Point's last successful TMD fetch (#64) | No | 77 rows | FR-12, FR-22, FR-24, FR-27 (#65) |
| `hourly_fetch_run` | One row per attempt of the hourly TMD fetch (#64) | No | 1 to 3 rows per slot run, at most 72 a day | FR-21, FR-24, FR-27 (#65) |

## 4. Table details

Types are SQLite storage classes. Every value in the Null and Default columns, every type not named in #9 or #14, and every index other than the key of `history_hour` comes from PR #25 (not merged) and is open under OQ-40 or OQ-41. Sensitivity is "General" for every column: the tables hold public weather data and fetch metadata only (SRS §5.3).

### `forecast_hour`

The hourly forecast values of each Point for today and the configured forecast days, as fetched at one scheduled slot (FR-01, FR-04). Retries within a slot add rows to the same set, because they carry the same `scheduled_slot` (#9; FR-02). The current set is the set of the latest `scheduled_slot` that is not older than 24 hours; a partial set still counts, and a Point missing from it is not filled from an earlier set (FR-12). The fetch job deletes rows older than 24 hours at every run (FR-05).

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| point_id | TEXT | No | | PK part (PR #25, not merged; OQ-41) | General | The Point, as its `dist_code` in the reference file (#9; TD-14). Not a foreign key |
| time_epoch | INTEGER | No | | PK part (PR #25, not merged; OQ-41) | General | The instant of the hour (#9). Unit: OQ-40 |
| date_bkk | TEXT | No | | `YYYY-MM-DD` | General | Asia/Bangkok calendar date of `time_epoch`, worked out from the timezone database at write time (#9; NFR-15). Days for the Daily Max Heat Index are grouped on it, and a day counts only with every hour from 10:00 to 18:00 (FR-08) |
| fetched_at | INTEGER (PR #25, not merged) | No | | Indexed (PR #25, not merged) | General | When the row was fetched. PR #25 measures the 24-hour expiry and the current set from it; which time the ages are measured from is OQ-31 |
| scheduled_slot | INTEGER (PR #25, not merged) | No | | PK part (PR #25, not merged; OQ-41) | General | The slot this row belongs to: 06:00 or 18:00 Asia/Bangkok of one day (#14; TD-08). Groups the rows of one forecast set |
| temp_c | REAL | No | | | General | Air temperature in °C from the provider (#9). Input to the Heat Index (FR-07) |
| humidity | REAL (PR #25, not merged) | No | | | General | Relative humidity in % from the provider (#9). Input to the Heat Index (FR-07). The recorded samples hold whole numbers (`docs/research/weatherapi-samples/`) |
| heatindex_c | REAL | No | | | General | The provider's heat index in °C, kept for manual checks only. Never shown, never used for a Risk Level (ADR 0001; FR-04; X9) |

- **Indexes:** primary key `(scheduled_slot, point_id, time_epoch)` (PR #25, not merged; OQ-41). `forecast_hour_fetched_at` on `fetched_at`, for the expiry delete and the current-set lookup (PR #25, not merged; OQ-40).
- **Check constraints:** none in PR #25. `date_bkk` format and the 24-hour expiry are enforced by the fetch job, not by the database (FR-05, NFR-15).
- **Not stored:** `feelslike_c` and `wetbulb_c`, although the provider returns them (#9; FR-04).
- **Missing values:** whether an hour with no `temp_c` or `humidity` is stored or skipped follows the answer to OQ-26. PR #25 makes both columns NOT NULL, which means such an hour cannot be stored.

### `history_hour`

The hourly values of yesterday for each Point, written only when the provider returned all 24 hours of that day (FR-03). Rows are appended once per Point and hour and are never replaced or deleted (#9, #20). The 5-day trend reads this table only (FR-17). Hourly values for recomputing the Heat Index after a formula correction come from here (ADR 0001; #9).

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| point_id | TEXT | No | | PK part (#9, #20) | General | The Point, as its `dist_code` (#9; TD-14). Not a foreign key |
| time_epoch | INTEGER | No | | PK part (#9, #20) | General | The instant of the hour (#9). Unit: OQ-40 |
| date_bkk | TEXT | No | | `YYYY-MM-DD`; indexed (PR #25, not merged) | General | Asia/Bangkok calendar date of `time_epoch` (#9; NFR-15). The fetch job counts a Point's hours on yesterday's `date_bkk` to decide whether to request history again (FR-03) |
| fetched_at | INTEGER (PR #25, not merged) | No | | | General | When the row was fetched (#9) |
| temp_c | REAL | No | | | General | Air temperature in °C (#9) |
| humidity | REAL (PR #25, not merged) | No | | | General | Relative humidity in % (#9) |
| heatindex_c | REAL | No | | | General | The provider's heat index in °C, for manual checks only (ADR 0001; X9) |

- **Indexes:** primary key `(point_id, time_epoch)` (#9, #20). It also stops a repeated fetch from adding a duplicate hour (TRD §12, "re-run makes no duplicate rows"). `history_hour_date_bkk` on `date_bkk`, for the trend and the completeness check (PR #25, not merged; OQ-40).
- **Check constraints:** none. The rule "store a day only when all 24 hours arrived" is enforced by the fetch job (FR-03).
- **Not stored:** `feelslike_c` and `wetbulb_c` (#9).

### `fetch_run`

One row per fetch attempt, kept without limit (#9; FR-06). The web server finds the latest successful run here to decide whether its cache is still valid (FR-27), and `/health` and the page read the age and completeness of the latest set (FR-21, FR-24). The operator reads it as the fetch log (NFR-12). Errors for single Points are not stored here: the job prints them to stdout, which the systemd journal collects (#9).

| Column | Data type | Null | Default | Key / Constraint | Sensitivity | Description |
|---|---|---|---|---|---|---|
| id | INTEGER | No | Next row id (PR #25, not merged) | PK, `AUTOINCREMENT` (PR #25, not merged) | General | Attempt id (#9). The web cache compares it to detect a new successful run (FR-27) |
| scheduled_slot | INTEGER (PR #25, not merged) | No | | | General | The slot the attempt belongs to, 06:00 or 18:00 Asia/Bangkok (#9; TD-08). Same value as `forecast_hour.scheduled_slot` of the rows it wrote |
| attempt | INTEGER | No | | 1 to 4 (#9); no CHECK in PR #25 | General | Attempt number within the slot: 1 is the first try, 2 to 4 are the retries (FR-02) |
| started_at | INTEGER (PR #25, not merged) | No | | | General | When the attempt started (#9) |
| finished_at | INTEGER (PR #25, not merged) | Yes (PR #25, not merged) | | | General | When the attempt ended (#9). Empty while the attempt runs, and stays empty if the job stops before the end (TD-19) |
| status | TEXT | Yes (PR #25, not merged) | | Enum `fetch_run_status` (§6) | General | Outcome of the attempt: `ok`, `partial` or `failed` (#9). Value while the attempt runs: OQ-42. Exact meaning of each value per attempt: OQ-43 |
| forecast_points | INTEGER | No | 0 (PR #25, not merged) | | General | Number of Points that returned forecast data (#9, #14). Counted per attempt or per slot: OQ-44 |
| history_points | INTEGER | No | 0 (PR #25, not merged) | | General | Number of Points that returned a complete history day (#9, #14). Counted per attempt or per slot: OQ-44 |
| error | TEXT | Yes | | | General | The attempt-level error, for example a 403 quota answer that stopped the attempt (#9; FR-01). Must never contain the API key or a request URL that holds it (NFR-05; TRD §8) |

- **Indexes:** primary key on `id` only (PR #25, not merged). The table stays small (§3), so no other index is proposed.
- **Check constraints:** `status` in `ok`, `partial`, `failed` (#9). PR #25 (head dc60591, not merged) adds the CHECK constraint `fetch_run_status`: `status` is NULL or one of the three values; the NULL depends on OQ-42. `attempt` has no CHECK in PR #25. Whether to keep these constraints and add one for `attempt` is part of OQ-40.
- **No call count.** The table counts Points, not provider calls. NFR-04's Measure sums calls "recorded in the fetch log", which this table cannot give. No column is added without a decision (OQ-39).

### `point_hour`, `point_fetch` and `hourly_fetch_run`

The hourly TMD fetch (`pnpm fetch:tmd`, #64) writes these three tables beside the ones above, which it never touches. The values, the last fetches and the attempt's result are written in one transaction. `time_epoch` is in Unix seconds, as above. The other times are in Unix milliseconds, so that the rules on 24 hours, five minutes and the lease hold to the instant. Since #65 the page and `/health` read these three tables only, and nothing reads the ones above but the WeatherAPI job, until #68. The page reads `point_hour` for eight dates at a time, through its index on `date_bkk`: 7.6 ms on a year of rows, against 61 ms for a scan (#65).

| Table | Column | Data type | Null | Key / Constraint | Description |
|---|---|---|---|---|---|
| `point_hour` | point_id | TEXT | No | PK part | The Point, as its `dist_code` |
| | time_epoch | INTEGER | No | PK part | The instant of the hour |
| | date_bkk | TEXT | No | Indexed | Asia/Bangkok calendar date of `time_epoch` |
| | temp_c | REAL | No | | Air temperature in °C. A later fetch that has the hour replaces it |
| | humidity | REAL | No | | Relative humidity in %, replaced with it |
| `point_fetch` | point_id | TEXT | No | PK | The Point |
| | scheduled_slot | INTEGER | No | | The slot of the Point's last successful fetch. The rows of one slot are the Points that slot has |
| | fetched_at | INTEGER | No | | When the Point's last request was answered. The Point's forecast expires 24 hours later |
| `hourly_fetch_run` | id | INTEGER | No | PK, `AUTOINCREMENT` | Attempt id |
| | scheduled_slot | INTEGER | No | Unique with `attempt` | The top of an Asia/Bangkok hour |
| | attempt | INTEGER | No | Unique with `scheduled_slot` | 1 to 3 |
| | started_at | INTEGER | No | | When the attempt started |
| | finished_at | INTEGER | Yes | | When it stored its result. Empty while it runs, and for good when it was killed |
| | status | TEXT | Yes | `ok`, `partial`, `failed` or NULL | The slot after the attempt: every Point, some, or none |
| | slot_points | INTEGER | No | Default 0 | The Points the slot has after the attempt, over all its attempts |
| | fetched_points | INTEGER | No | Default 0 | The Points this attempt fetched |
| | error | TEXT | Yes | | Why the attempt stopped, or its first failure. Never holds the token |

## 5. Relationships

There are no foreign keys. Issue #9 decides "no tables and no foreign keys" for the reference data, and no source links the three tables by key. The links below are logical: the code joins on them, and the database does not enforce them.

| From table | To table | Type | FK | On delete |
|---|---|---|---|---|
| `forecast_hour` | `fetch_run` | N:N on `scheduled_slot` (one slot has 1 to 4 attempts and up to one set of rows) | None. Logical link by equal `scheduled_slot` values (#9, #14) | Not applicable: no FK. The fetch job deletes expired `forecast_hour` rows; `fetch_run` rows stay (FR-05, FR-06) |
| `forecast_hour` | Point reference file (not a table) | N:1 | None. `point_id` = `dist_code` (#9; TD-14) | Not applicable: the reference data is a file in the repository |
| `history_hour` | Point reference file (not a table) | N:1 | None. `point_id` = `dist_code` (#9; TD-14) | Not applicable: the reference data is a file in the repository |

If a Point is removed from the reference file in a later image, its rows stay in `history_hour` with a `point_id` that the file no longer lists. No source says what the read model does with such rows; nothing in the first version removes a Point.

## 6. Enums and lookups

| Name | Allowed values | Meaning |
|---|---|---|
| `fetch_run_status` (column `fetch_run.status`) | `ok`, `partial`, `failed` | Outcome of one fetch attempt (#9, #14, #18). `ok`: every Point requested returned data. `partial`: some Points did not; the set still counts as the latest, and the missing Points show as "ไม่มีข้อมูล" (FR-12). `failed`: no usable result, or the attempt stopped, for example on a 403 quota answer (FR-01). The web cache looks for the latest run of status `ok` or `partial` (TD-05). Whether history counts toward `ok`, and how a retry that requests only the failed Points sets its status, is open (OQ-43). Value while running: OQ-42 |
| `fetch_run.attempt` | `1`, `2`, `3`, `4` | 1 is the first try of a slot; 2 to 4 are the up to 3 retries in the same hour (#9; FR-02) |
| Scheduled slot | 06:00 and 18:00 Asia/Bangkok of a day | The times stored in `scheduled_slot` (#9; TD-08). Stored as an instant, not as a code |
| Point (`point_id`) | The 77 `dist_code` values of `src/lib/reference/points.json`, built from `data/thai_mueang_and_bkk_khet_coordinates.csv`. Older rows may hold one of the 49 other Bangkok khet, which were Points before #62: no count, value or set age uses them | Lookup in the repository, not in the database (TD-14). Checked by the reference-data test (NFR-20) |

**Values that are computed, never stored.** The App Flow shows these, but no column holds them, so they need no enum here. They are listed so the App Flow can be checked against the same spelling:

| Name | Values | Source |
|---|---|---|
| Risk Level | `เฝ้าระวัง` (27.0–32.9), `เตือนภัย` (33.0–41.9), `อันตราย` (42.0–51.9), `อันตรายมาก` (≥ 52.0) | Glossary; FR-10 |
| Label below every Risk Level | `ปกติ` (Province Heat Index below 27.0, shown in grey) | #1; FR-10 |
| Label for no data | `ไม่มีข้อมูล` (no Province Heat Index) | #9; FR-09, FR-12 |

## 7. Data access and privacy

SQLite has no users, roles or row-level security. Access is decided by who can open the database file: the two Compose services, which mount the volume, and the operator, who has a shell on the host. The public user classes never reach the database directly; they read only what the `web` service renders.

| Role (SRS §2.3) | Table | Permission (R/W/D) | Row-level condition | Meets |
|---|---|---|---|---|
| General public | `point_hour`, `point_fetch`, `hourly_fetch_run` | None directly. Reads computed values through the page (`GET /`) | Not applicable. The page shows only Points that have not expired (FR-12), the trend of past days (FR-17) and the Data Time (FR-21); never `heatindex_c` (X9) or the fetch log | NFR-07 |
| Public health staff | `point_hour`, `point_fetch`, `hourly_fetch_run` | None directly. Same page as the general public (X3) | Not applicable | NFR-07 |
| System operator | All tables | R, W, D through a shell on the host, outside the application | None | NFR-10, NFR-11, NFR-12 |
| `web` service (system process, not a user class) | `point_hour`, `point_fetch`, `hourly_fetch_run` | R. Also runs migrations at start (§8) | None | FR-24, FR-27, NFR-19 |
| `fetch` service (system process, not a user class) | `forecast_hour` | R, W, D (deletes rows older than 24 hours) | None | FR-01, FR-05 |
| `fetch` service | `history_hour` | R, W (append only, never updates or deletes) | None | FR-03, NFR-11 |
| `fetch` service | `fetch_run` | R, W (inserts one row per attempt and closes it) | None | FR-06, NFR-12 |
| UptimeRobot (system actor) | All tables | None directly. Reads `/health`, which reads the latest set's age and the number of Provinces with no data | Not applicable | FR-24, NFR-09 |

| Topic | Implementation in the database | Meets |
|---|---|---|
| Personal data | None. No column holds data about a person: the tables hold weather values, Point codes and fetch metadata. There is no login and no user table (X3; SRS §5.3). Visitor analytics, if any, would need a new decision (OQ-23) | SRS §5.3 |
| Encryption | None at rest: the file holds only public weather data. In transit, no network access to the database exists: both services open the file on a local volume (TD-02). The API key is never written to any column (`fetch_run.error` included) | NFR-05, NFR-07 |
| Retention | `forecast_hour`: deleted by the fetch job at every run once older than 24 hours (FR-05; C3; reference time OQ-31). `history_hour` and `fetch_run`: kept without limit; review when the database file exceeds 1 GB (NFR-11). No delete path exists for either | FR-05, NFR-11 |
| Audit | `fetch_run` records every fetch attempt with slot, attempt number, times, status, Point counts and error. Per-Point errors go to the systemd journal, not to a table (#9) | NFR-12 |
| Backup | The whole file is copied nightly with `sqlite3 .backup` into a backup volume inside the LXC, which vzdump includes (TD-16). Number kept and restore test: OQ-27 | NFR-10 |
| Concurrent access | WAL mode and a `busy_timeout`, so the `web` reader and the `fetch` writer do not block each other. PR #25 (not merged) sets `busy_timeout = 5000` ms; the value is OQ-35 | NFR-19 |

## 8. Migration

- **Tool:** drizzle-kit generates SQL migrations from the drizzle schema; `drizzle-orm`'s migrator applies them (TD-03; #14, #15). PR #25 (not merged) keeps the schema in `src/lib/server/db/schema.ts` and the migrations in `drizzle/`.
- **Rules:**
  - Both the `web` service and the `fetch` job apply pending migrations when they start (#9, #14; NFR-19).
  - Migrations only add. A column that the previous image still uses is never dropped or renamed within one deploy, so an old `fetch` run and a new `web` can share the file during a deploy (#9; NFR-19; TD-03). Removing a column takes two deploys.
  - Migrations are not reversible: no source asks for down migrations, and there is no staging environment (TRD §9). Each migration is reviewed, and a test starts the old and the new image against one database (NFR-19; tool: OQ-34).
  - Changing a column that holds real history (`history_hour`) needs a human decision first: history cannot be fetched again on the Free plan (C2).
- **Legacy data migration:** Not applicable: no earlier system or data exists.

## 9. Schema change history

| Version | Date | Migration | Change | Author |
|---|---|---|---|---|
| 0.4 | 2026-12-17 | None (document only) | The page and `/health` read the three TMD tables and no old one (#65) | Craftman for the repository owner |
| 0.3 | 2026-12-17 | `0002_hourly_forecast` | Added `point_hour`, `point_fetch` and `hourly_fetch_run` for the hourly TMD fetch (#64). No old table or row changes | Craftman for the repository owner |
| 0.2 | 2026-12-14 | None (document only) | Replaced the provisional open-question IDs with OQ-40 to OQ-44 of SRS §6.4. The 24-hour expiry in §1 and §3 now leaves the reference time open (OQ-31), as §4 and §7 do. PR #25 moved to head dc60591, which adds a CHECK constraint on `status` (§4). | Document-writer (AI agent) for the repository owner |
| 0.1 | 2026-12-13 | `0000_init` in PR #25 (not merged, head 4ca9a5a) | Initial tables `forecast_hour`, `history_hour` and `fetch_run`, as decided in #9 and #14 | Document-writer (AI agent) for the repository owner; migration by Craftman in PR #25 |
