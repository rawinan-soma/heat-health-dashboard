# Fetch job

The fetch job runs twice a day for a Scheduled Slot. Each attempt requests the hourly forecast of every Point not yet in the slot's Forecast Set, at most 10 requests a second, and records a Fetch Run. Its `status` and `forecast_points` describe the set after the attempt, and `fetched_points` counts what the attempt itself got. Up to three retries follow within the hour after the slot, 15 minutes after the previous attempt ended, asking only for the failed Points. Every attempt deletes forecast hours older than 24 hours. The page and `/health` read only what it stored.

## Sub-features

- `fetch-ok` stores every Point and records the run `ok`.
- `fetch-partial` stores the Points that answered and records `partial`, logging each failed Point.
- `fetch-retry` asks only for the failed Points again, until the set is complete or four attempts ran.
- `fetch-failed` stores nothing and records `failed`, exiting 1.
- `fetch-rate-limit` waits for `Retry-After` after HTTP 429 (code 2012) and asks the same Point again. The limit is per account, so an attempt waits at most five times in all, and never longer than a minute. Past that it stops and leaves the rest to the next attempt.
- `fetch-quota` stops the attempt at the first HTTP 403 code 2007, records it `failed` and retries no more.
- `fetch-malformed` counts a malformed body as a failed Point.
- `fetch-expiry` deletes forecast hours older than 24 hours on every attempt.

## How to get to it (user POV)

- The operator's scheduler runs the `fetch` service. Users see its result on the page.

## Driving it with control.ts

Preconditions:

- A live run. The fetch always goes to the fake WeatherAPI. Retries happen only when the fetch's clock is within the hour after 06:00 or 18:00 Asia/Bangkok. The scenarios about retries default their fetch clock to 06:01 on 2026-12-13 (`IN_RETRY_HOUR` in `control.ts`). The baseline fetch at 12:00 makes one attempt.

- **Partial.** The baseline launch does it. `fetch-1.log` shows `fetch: point 9601: HTTP 500 ...` and `run 1 attempt 1 partial, 125 points`, with 126 requests to the fake.
- **OK.** Run `C launch --run full --scenario full`. The launch JSON shows exit 0, 126 requests and `run 1 attempt 1 ok, 126 points`.
- **Retry.** Run `C launch --run retry --scenario retry`. 128 requests. `fetch-1.log` ends with `run 2 attempt 2 partial, 125 points` and `run 3 attempt 3 ok, 126 points`. `C doctor` shows the three `started_at` values 15 minutes and some seconds apart.
- **Retries run out.** Run `C launch --run malformed --scenario malformed`. 132 requests (126 and 2 per retry). Four attempts, the last `partial, 124 points`. `C drive tooltip --run malformed` reads `ยะลา ไม่มีข้อมูล` and `นราธิวาส ไม่มีข้อมูล`.
- **Failed.** Run `C launch --run all-fail --scenario all-fail`. Exit 1, 504 requests (126 for each of four attempts), the last line `run 4 attempt 4 failed, 0 points`.
- **Rate limit.** Run `C launch --run rate-limit --scenario rate-limit`. 128 requests (126 and one more each for Phitsanulok and Chiang Mai), one attempt `ok, 126 points`, and no error lines.
- **Rate limit stops the attempt.** Run `C launch --run rate-limit-stop --scenario rate-limit-stop`. 132 requests. Attempt 1 ends `partial, 81 points` at the sixth 429 and attempt 2 `ok, 126 points`. `C doctor` shows attempt 1's error `rate limited, attempt stopped; point 1006: HTTP 429 ...` and attempt 2's `fetched_points` 45.
- **Quota.** Run `C launch --run quota --scenario quota`. Exit 1 after 1 request. `fetch: point 1101: HTTP 403 code 2007: ...` and `run 1 attempt 1 failed, 0 points`. `C doctor` shows the error `quota exceeded, attempt stopped; ...`.
- **New slot.** Run `C fetch --run <id> --at 2026-12-13T11:01:00Z`. This is the 18:00 Asia/Bangkok slot, so it is attempt 1 of a new slot.
- **Proof.** `fetch-<n>.log` per fetch, the `fetch_run` rows with `fetched_points`, `started_at` and `error` from `C doctor`, and a `drive map` after the fetch.

## Gotchas

- A fetch at the default clock lands in the same slot as the launch fetch. It asks only for the Points missing from that slot's set, so after an `ok` set it sends no requests and records another `ok` attempt.
- An hour's `fetched_at` is the start of the attempt that fetched it, in whole seconds. `/health` and the page date a set by its oldest hours that have not expired, so a retry never makes a set look newer.
- Expiry deletion happens in the fetch job only. The page hides expired hours whether or not a fetch has deleted them yet, so check the page for expiry (see `no-data-banner.md`), not the row count.
