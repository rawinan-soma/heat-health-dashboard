# Fetch job

The hourly job (`pnpm fetch:tmd`, `src/lib/server/fetch/fetch-tmd.ts`) asks TMD for the hourly forecast of every Point the hour has not fetched yet, and stores each answer over what it had: an hour is replaced, never removed, and each Point keeps the time of its last fetch. An attempt records an hourly Fetch Run with its `status`, the Points of the slot over all attempts (`slot_points`) and its own (`fetched_points`). The page and `/health` read only what this job stored. Its retries, rate limit and lease are covered by `fetch-tmd.test.ts`, `hourly-fetch.test.ts` and the `forecast-lifecycle` checks; the journeys here show what its runs change on the page.

## Sub-features

- `tmd-partial` stores the Points that answered and records `partial`.
- `tmd-keeps` leaves a failed Province the values it had, under the new Data Time, until its last fetch is more than 24 hours old.
- `tmd-evening` leaves today's highest value as it was when a later run brings only the rest of the day.
- `tmd-data-time` moves the Data Time at 67 Points and not at 66.
- `tmd-failed` stores nothing and records `failed`, exiting 1.

## How to get to it (user POV)

- The operator's scheduler runs the `fetch` service. Users see its result on the page.

## Driving it with control.ts

Preconditions:

- A live run. The fetch always goes to a fake API. Its clock defaults to 06:01 on 2026-12-13 (`FETCH_AT` in `tests/e2e/database.ts`), while the server's stays at 12:00.

- **Partial.** The baseline launch does it. Narathiwat fails on every attempt, so `fetch-1.log` shows partial attempts with `76 of 77 points`.
- **A failed Province keeps its values.** On a baseline run, `C fetch --run <id> --scenario chiang-mai-fails --at 2026-12-13T00:01:00Z` (the 07:00 slot). `C drive tooltip --run <id> 50 96` passes: Chiang Mai still reads `24.8 °C`, and Narathiwat, which had none, now has a value. `C drive cards` shows `07:00 น.`, and `C doctor` shows Chiang Mai's older `point_fetch`.
- **Evening.** Run `C launch --run evening --now 2026-12-13T11:30:00Z`, then `C fetch --run evening --scenario evening --at 2026-12-13T11:01:00Z`. The 18:00 slot brings only the hours from 20:00, 10 °C cooler. `C drive cards --run evening` has `pinned: true`: the today cards are those of the morning, the stamp is `18:00 น.` and the forecast cards are cooler. `C drive map` and `C drive tooltip` pass with the `e2e` levels and texts.
- **66 and 67 Points.** `C launch --run many --scenario many-missing`: `66 of 77 points`, and `C drive cards` has no stamp. `C launch --run ten --scenario ten-missing`: `67 of 77 points`, and the stamp is `06:00 น.`. Then `C fetch --run ten --scenario many-missing --at 2026-12-13T01:01:00Z` (the 08:00 slot) leaves the stamp at `06:00 น.`.
- **Malformed.** Run `C launch --run malformed --scenario malformed`. The attempts are partial with `75 of 77 points`. `C drive tooltip --run malformed` reads `ยะลา ไม่มีข้อมูล` and `นราธิวาส ไม่มีข้อมูล`.
- **Failed.** Run `C launch --run all-fail --scenario all-fail`. Exit 1, and the last line has `failed, 0 of 77 points`.
- **Lease.** On a `full` run, run `C fetch --run <id> --at 2026-12-13T00:10:00Z --unfinished-since 2026-12-13T00:00:01Z` (the 07:00 slot, with an attempt that has not finished). Exit 0, 0 requests, and the one line `fetch: no attempt for the slot 2026-12-13T00:00:00.000Z at 2026-12-13T00:10:00.000Z: attempt 1, started at 2026-12-13T00:00:01.000Z, has not finished`. The page and the Dashboard Image's button stay as they were.
- **Proof.** `fetch-<n>.log` per fetch, the `hourly_fetch_run` rows and the `point_hour by day` line from `C doctor`, and a `drive` recipe after the fetch.

## The old job, until #68

The WeatherAPI job (`pnpm fetch`, `src/lib/server/fetch/main.ts`) runs twice a day for a Scheduled Slot. Each attempt requests the hourly forecast of every Point not yet in the slot's Forecast Set, at most 10 requests a second, and records a Fetch Run. Its `status` and `forecast_points` describe the set after the attempt, and `fetched_points` counts what the attempt itself got. Up to three retries follow within the hour after the slot, 15 minutes after the previous attempt ended, asking only for the failed Points. Every attempt deletes each Forecast Set whose oldest fetch is more than 24 hours old. After its forecasts, an attempt that was not stopped asks yesterday's history of every Point that lacks some of its 24 hours, keeps only complete answers, and counts the Points it kept in `history_points`; history never changes the status or causes a retry. The page and `/health` read nothing it stored, so its proof is in the logs and in `C doctor`.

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
- `fetch-lease` runs one attempt of a slot at a time: while a Fetch Run with no status started less than 15 minutes ago, another job makes no attempt and calls nothing; an older one counts as crashed and still counts toward the four. `run-fetch.test.ts` and the `forecast-lifecycle` checks cover it.

Preconditions:

- A run launched with one of the old job's scenarios. The fetch always goes to the fake WeatherAPI. A slot has at most four attempts, all starting within the hour after 06:00 or 18:00 Asia/Bangkok, and a fetch outside that hour calls nothing.

- **OK.** Run `C launch --run old --scenario old-job`. The launch JSON shows exit 0, 154 requests and `run 1 attempt 1 ok, 77 points, history of 77 points`.
- **Retry.** Run `C launch --run retry --scenario retry`. 158 requests. `fetch-1.log` ends with `run 2 attempt 2 partial, 76 points, history of 0 points` and `run 3 attempt 3 ok, 77 points, history of 1 points`. `C doctor` shows the three `started_at` values 15 minutes and some seconds apart.
- **Rate limit.** Run `C launch --run rate-limit --scenario rate-limit`. 158 requests (154, and one more each for the forecast and the history of Phitsanulok and Chiang Mai), one attempt `ok, 77 points, history of 77 points`, and no error lines.
- **Rate limit stops the attempt.** Run `C launch --run rate-limit-stop --scenario rate-limit-stop`. 160 requests. Attempt 1 ends `partial, 48 points, history of 0 points` at the sixth 429, before any history, and attempt 2 `ok, 77 points, history of 77 points`. `C doctor` shows attempt 1's error `rate limited, attempt stopped; point 6201: HTTP 429 ...` and attempt 2's `fetched_points` 29. This scenario's 429s hit forecasts only.
- **Quota.** Run `C launch --run quota --scenario quota`. Exit 1 after 1 request, and no history asked. `fetch: point 1101: HTTP 403 code 2007: ...` and `run 1 attempt 1 failed, 0 points, history of 0 points`.
- **Short history.** Run `C launch --run short --scenario history-short`. 154 requests, one attempt `ok, 77 points, history of 0 points` (no retry), every Point logged `history point <code> of 2026-12-12: 13 of 24 hours, dropped`, and `C doctor` shows `history_hour by day []` and the error `77 history points failed; first: history point 1101 of 2026-12-12: 13 of 24 hours, dropped`.
- **Quota in history.** Run `C launch --run hquota --scenario history-quota`. Exit 0, 78 requests (77 forecasts and one history), one attempt `ok, 77 points, history of 0 points` and no retry. `C doctor` shows the error `quota exceeded, attempt stopped; history point 1101 of 2026-12-12: HTTP 403 code 2007: ...`.
- **New slot.** On an `old-job` run, run `C fetch --run <id> --at 2026-12-13T11:01:00Z`. This is the 18:00 Asia/Bangkok slot, so it is attempt 1 of a new slot.
- **No attempt left.** On an `old-job` run, run `C fetch --run <id> --at 2026-12-13T00:30:00Z` (07:30, outside the 06:00 slot's hour). Exit 0, 0 requests, and the one line `fetch: no attempt left for the slot 2026-12-12T23:00:00.000Z at ...: outside the hour after the slot`. `C doctor` shows no new `fetch_run` row.
- **Proof.** `fetch-<n>.log` per fetch, and the `fetch_run` rows with `fetched_points`, `history_points`, `started_at` and `error` and the `history_hour by day` line from `C doctor`.

## Gotchas

- A fetch at the default clock lands in the same slot as the launch fetch, as a later attempt of it. After an `ok` attempt it calls nothing.
- A Point's `fetched_at` in `point_fetch` is when its last TMD answer arrived, and `point_hour` has no such column. In the old job's `forecast_hour` and `history_hour`, `fetched_at` is the start of the attempt. The page judges a Point by its last fetch, and nothing deletes `point_hour` rows when a Point expires, so check the page for expiry (see `no-data-banner.md`), not the row count.
- An old-job scenario's answer applies to a Point's forecast and history alike unless its `respond` reads the endpoint.
