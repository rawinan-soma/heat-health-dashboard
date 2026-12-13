# Fetch job

The fetch job runs twice a day, requests the hourly forecast of all 126 Points, and stores them as the Forecast Set of the Scheduled Slot, recorded as a Fetch Run. The page and `/health` read only what it stored.

## Sub-features

- `fetch-ok` stores every Point and records the run `ok`.
- `fetch-partial` stores the Points that answered and records `partial`, logging each failed Point.
- `fetch-failed` stores nothing and records `failed`, exiting 1.
- `fetch-attempt` counts a second fetch in the same slot as attempt 2.

## How to get to it (user POV)

- The operator's scheduler runs the `fetch` service. Users see its result on the page.

## Driving it with control.ts

Preconditions:

- A live run. The fetch always goes to the fake WeatherAPI.

- **Partial.** The baseline launch does it. `fetch-1.log` shows `fetch: point 9601: HTTP 500 ...` and `run 1 attempt 1 partial, 125 points`, with 126 requests to the fake.
- **OK.** Run `C launch --run full --scenario full`. The launch JSON shows exit 0, 126 requests and `run 1 attempt 1 ok, 126 points`.
- **Failed.** Run `C fetch --run <id> --scenario all-fail`. Exit 1, `run 2 attempt 2 failed, 0 points`. `C doctor` shows the second row, `failed` with 0 points.
- **New slot.** Run `C fetch --run <id> --at 2026-12-13T12:00:00Z`. This is the 18:00 Asia/Bangkok slot, so it is attempt 1 of a new slot and `/health` reports `fetchedAt` `2026-12-13T12:00:00.000Z`.
- **Proof.** `fetch-<n>.log` per fetch, the `fetch_run` rows from `C doctor`, and a `drive map` after the fetch.

## Gotchas

- A fetch at the default clock lands in the same slot as the launch fetch, so its attempt number goes up.
- `FakeForecast` has no 429 or 403 answers yet. Retry and rate limits come with #18.
