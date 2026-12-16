# Fetch job

The fetch job runs twice a day for a Scheduled Slot. Each attempt requests the hourly forecast of every Point not yet in the slot's Forecast Set, at most 10 requests a second, and records a Fetch Run. Its `status` and `forecast_points` describe the set after the attempt, and `fetched_points` counts what the attempt itself got. Up to three retries follow within the hour after the slot, 15 minutes after the previous attempt ended, asking only for the failed Points. Every attempt deletes each Forecast Set whose oldest fetch is more than 24 hours old. After its forecasts, an attempt that was not stopped asks yesterday's history of every Point that lacks some of its 24 hours, keeps only complete answers, and counts the Points it kept in `history_points`; history never changes the status or causes a retry. The page and `/health` read only what it stored.

## Sub-features

- `fetch-ok` stores every Point and records the run `ok`.
- `fetch-partial` stores the Points that answered and records `partial`, logging each failed Point.
- `fetch-retry` asks only for the failed Points again, until the set is complete or four attempts ran.
- `fetch-failed` stores nothing and records `failed`, exiting 1.
- `fetch-rate-limit` waits for `Retry-After` after HTTP 429 (code 2012) and asks the same Point again. The limit is per account, so an attempt waits at most five times in all, and never longer than a minute. Past that it stops and leaves the rest to the next attempt.
- `fetch-quota` stops the attempt at the first HTTP 403 code 2007, records it `failed` and retries no more.
- `fetch-malformed` counts a malformed body as a failed Point.
- `fetch-expiry` deletes, on every attempt, each Forecast Set whose oldest fetch is more than 24 hours old, and each slot that holds only rows of old Bangkok khet (#62) once they are that old.
- `fetch-history-quota` stops the attempt at the first history 403 code 2007 and retries no more, but records the status of the Forecast Set (`ok` when complete).
- `fetch-history` asks yesterday's history of the incomplete Points after the forecasts, with the same pacing, 429 budget and quota stop, and appends complete days to `history_hour`.
- `fetch-history-short` drops a history answer with fewer than 24 hours of the day and logs it; the next attempt or slot asks again.
- `fetch-window` makes no attempt outside the hour after the slot or after four attempts, and calls nothing.
- `fetch-lease` runs one attempt of a slot at a time: while a Fetch Run with no status started less than 15 minutes ago, another job makes no attempt and calls nothing; an older one counts as crashed and still counts toward the four. `C fetch --unfinished-since <iso>` drives it with the row a killed job leaves; `run-fetch.test.ts` and the `forecast-lifecycle` checks cover two jobs at once.

## How to get to it (user POV)

- The operator's scheduler runs the `fetch` service. Users see its result on the page.

## Driving it with control.ts

Preconditions:

- A live run. The fetch always goes to the fake WeatherAPI. A slot has at most four attempts, all starting within the hour after 06:00 or 18:00 Asia/Bangkok, and a fetch outside that hour calls nothing. So the fetch's clock defaults to 06:01 on 2026-12-13 (`FETCH_AT` in `tests/e2e/database.ts`), while the server's stays at 12:00.

- **Partial.** The baseline launch does it. Narathiwat fails its forecast and its history on every attempt, so `fetch-1.log` shows four attempts, `partial, 76 points, history of 76 points` and then `history of 0 points`, and 160 requests to the fake (77 forecasts and 77 history, then 2 per retry). Each failure is logged twice: `point 9601: ...` and `history point 9601 of 2026-12-12: ...`.
- **OK.** Run `C launch --run full --scenario full`. The launch JSON shows exit 0, 154 requests and `run 1 attempt 1 ok, 77 points, history of 77 points`.
- **Retry.** Run `C launch --run retry --scenario retry`. 158 requests. `fetch-1.log` ends with `run 2 attempt 2 partial, 76 points, history of 0 points` and `run 3 attempt 3 ok, 77 points, history of 1 points`. `C doctor` shows the three `started_at` values 15 minutes and some seconds apart.
- **Retries run out.** Run `C launch --run malformed --scenario malformed`. 166 requests (154, then 4 per retry). Four attempts, the last `partial, 75 points, history of 0 points`. `C drive tooltip --run malformed` reads `ยะลา ไม่มีข้อมูล` and `นราธิวาส ไม่มีข้อมูล`.
- **Failed.** Run `C launch --run all-fail --scenario all-fail`. Exit 1, 616 requests (77 forecasts and 77 history for each of four attempts), the last line `run 4 attempt 4 failed, 0 points, history of 0 points`.
- **Rate limit.** Run `C launch --run rate-limit --scenario rate-limit`. 158 requests (154, and one more each for the forecast and the history of Phitsanulok and Chiang Mai), one attempt `ok, 77 points, history of 77 points`, and no error lines.
- **Rate limit stops the attempt.** Run `C launch --run rate-limit-stop --scenario rate-limit-stop`. 160 requests. Attempt 1 ends `partial, 48 points, history of 0 points` at the sixth 429, before any history, and attempt 2 `ok, 77 points, history of 77 points`. `C doctor` shows attempt 1's error `rate limited, attempt stopped; point 6201: HTTP 429 ...` and attempt 2's `fetched_points` 29. This scenario's 429s hit forecasts only.
- **Quota.** Run `C launch --run quota --scenario quota`. Exit 1 after 1 request, and no history asked. `fetch: point 1101: HTTP 403 code 2007: ...` and `run 1 attempt 1 failed, 0 points, history of 0 points`.
- **Short history.** Run `C launch --run short --scenario history-short`. 154 requests, one attempt `ok, 77 points, history of 0 points` (no retry), every Point logged `history point <code> of 2026-12-12: 13 of 24 hours, dropped`, and `C doctor` shows `history_hour by day []` and the error `77 history points failed; first: history point 1101 of 2026-12-12: 13 of 24 hours, dropped`.
- **Quota in history.** Run `C launch --run hquota --scenario history-quota`. Exit 0, 78 requests (77 forecasts and one history), one attempt `ok, 77 points, history of 0 points` and no retry. `C doctor` shows the error `quota exceeded, attempt stopped; history point 1101 of 2026-12-12: HTTP 403 code 2007: ...`.
- **Lease.** On a `full` run, run `C fetch --run <id> --at 2026-12-12T23:20:00Z --unfinished-since 2026-12-12T23:05:01Z` (an attempt 14 min 59 s old). Exit 0, 0 requests, and the one line `fetch: no attempt for the slot 2026-12-12T23:00:00.000Z at 2026-12-12T23:20:00.000Z: attempt 2, started at 2026-12-12T23:05:01.000Z, has not finished`. Then `C fetch --run <id> --at 2026-12-12T23:20:01Z` (the lease is over): it records attempt 3 `ok` and sends no requests, as the set is complete. `C doctor` shows attempt 2 with no status.
- **New slot.** Run `C fetch --run <id> --at 2026-12-13T11:01:00Z`. This is the 18:00 Asia/Bangkok slot, so it is attempt 1 of a new slot.
- **No attempt left.** Run `C fetch --run <id> --at 2026-12-13T00:30:00Z` (07:30, outside the 06:00 slot's hour), or `C fetch --run <baseline>` (its slot already had four attempts). Exit 0, 0 requests, and the one line `fetch: no attempt left for the slot 2026-12-12T23:00:00.000Z at ...: it had 4 attempts` when the slot already had four attempts (the baseline), or `...: outside the hour after the slot` when it had fewer (a `full` run's slot, which has one). `C doctor` shows no new `fetch_run` row.
- **Proof.** `fetch-<n>.log` per fetch, the `fetch_run` rows with `fetched_points`, `history_points`, `started_at` and `error` and the `history_hour by day` line from `C doctor`, and a `drive map` or `drive trend` after the fetch.

## The hourly TMD fetch (#64)

`pnpm fetch:tmd` (`src/lib/server/fetch/fetch-tmd.ts`) is another job beside this one. It writes `point_hour`, `point_fetch` and `hourly_fetch_run`, which the page and `/health` do not read yet, so `control.ts` does not drive it. `runFetchTmdEntry` in `src/lib/server/testing/fetch-tmd-entry.ts` runs the real entry against the fake TMD, as `fetch-tmd.test.ts` does. Never run `pnpm fetch:tmd` yourself for verification without `TMD_BASE_URL`: it calls the real API.

## Gotchas

- A fetch at the default clock lands in the same slot as the launch fetch. It asks only for the Points missing from that slot's set and the Points whose yesterday lacks hours, so after an `ok` set with complete history it sends no requests and records another `ok` attempt.
- A scenario's answer applies to a Point's forecast and history alike unless its `respond` reads the endpoint, so a Point that fails its forecast usually fails its history too. After four attempts it calls nothing.
- An hour's `fetched_at` is the start of the attempt that fetched it, in whole seconds. `/health` and the page date a set by its oldest fetch, so a retry never makes a set look newer.
- A Forecast Set expires as a whole, 24 hours after its oldest fetch. The fetch job deletes whole expired sets, and the page hides an expired set whether or not a fetch has deleted it yet, so check the page for expiry (see `no-data-banner.md`), not the row count.
