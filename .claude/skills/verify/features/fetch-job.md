# Fetch job

The hourly job (`pnpm fetch:tmd`, `src/lib/server/fetch/fetch-tmd.ts`) asks TMD for the hourly forecast of every Point the hour has not fetched yet, and stores each answer over what it had: an hour is replaced, never removed, and each Point keeps the time of its last fetch. An attempt records an hourly Fetch Run with its `status`, the Points of the slot over all attempts (`slot_points`) and its own (`fetched_points`). The page and `/health` read only what this job stored. Its retries, rate limit and lease are covered by `fetch-tmd.test.ts`, `hourly-fetch.test.ts` and the `forecast-lifecycle` checks; the journeys here show what its runs change on the page.

The same process runs a second job beside it, which asks WeatherAPI for the day after tomorrow of each Point (#87), with Fetch Runs of its own (`weatherapi_fetch_run`) and one row per Point (`weatherapi_point_day`). Its log lines start with `fetch: weatherapi`. Nothing it does changes TMD's rows, runs or the exit code (`fetch-tmd.test.ts`).

## Sub-features

- `tmd-partial` stores the Points that answered and records `partial`.
- `tmd-keeps` leaves a failed Province the values it had, under the new Data Time, until its last fetch is more than 24 hours old.
- `tmd-evening` leaves today's highest value as it was when a later run brings only the rest of the day.
- `tmd-data-time` moves the Data Time at 67 Points and not at 66.
- `weatherapi-fails` leaves only the day after tomorrow without data when WeatherAPI refuses the key.
- `tmd-failed` stores nothing and records `failed`, exiting 1.

## How to get to it (user POV)

- The operator's scheduler runs the `fetch` service. Users see its result on the page.

## Driving it with control.ts

Preconditions:

- A live run. The fetch always goes to the fake TMD and the fake WeatherAPI. Its clock defaults to 06:01 on 2026-12-13 (`FETCH_AT` in `tests/e2e/database.ts`), while the server's stays at 08:00.

- **Partial.** The baseline launch does it. Narathiwat fails on every attempt, so `fetch-1.log` shows partial attempts with `76 of 77 points`.
- **A failed Province keeps its values.** On a baseline run, `C fetch --run <id> --scenario chiang-mai-fails --at 2026-12-13T00:01:00Z` (the 07:00 slot). `C drive tooltip --run <id> 50 96` passes: Chiang Mai still reads `24.8 °C`, and Narathiwat, which had none, now has a value. `C drive cards` shows `07.00 น.`, and `C doctor` shows Chiang Mai's older `point_fetch`.
- **Evening.** Run `C launch --run evening --now 2026-12-13T11:30:00Z`, then `C fetch --run evening --scenario evening --at 2026-12-13T11:01:00Z`. The 18:00 slot brings only the hours from 20:00, 10 °C cooler. `C drive cards --run evening` has `pinned: true`: the cards are those of the morning and the stamp has `18.00 น.`. `C drive trend --run evening` has `pinned.outlook: true`: tomorrow is cooler, 23.2, and the day after keeps WeatherAPI's 36.4. `C drive map` and `C drive tooltip` pass with the `e2e` levels and texts.
- **66 and 67 Points.** `C launch --run many --scenario many-missing`: `66 of 77 points`, and `C drive cards` has no stamp. `C launch --run ten --scenario ten-missing`: `67 of 77 points`, and the stamp has `06.00 น.`. Then `C fetch --run ten --scenario many-missing --at 2026-12-13T01:01:00Z` (the 08:00 slot) leaves the stamp at `06.00 น.`.
- **Malformed.** Run `C launch --run malformed --scenario malformed`. The attempts are partial with `75 of 77 points`. `C drive tooltip --run malformed` reads `ยะลา ไม่มีข้อมูล` and `นราธิวาส ไม่มีข้อมูล`.
- **Empty hours.** Run `C launch --run empty --scenario empty-hours`. The attempt is `ok` with `77 of 77 points`, though every answer for 12-14 has `"data":[]` from 12:00. `C drive trend --run empty` shows `2026-12-14 36.3` with the note `14 ธ.ค.: ข้อมูลถึง 11.00 น.`, because that day stops at 11:00 and is a Partial Day. `C doctor` counts 12 hours on 12-14 for each Point.
- **An hour with a value no weather has.** Run `C launch --run absurd --scenario absurd-hour`. The attempt is `ok` with `77 of 77 points`. `C drive tooltip --run absurd 96` reads `นราธิวาส ไม่มีข้อมูล`, and `C drive cards --run absurd` shows today at 38.2 °C, เตือนภัย, the mean of the other 76 Provinces.
- **WeatherAPI refuses the key.** Run `C launch --run wf --scenario weatherapi-fails`. Exit 0 and the TMD lines of the baseline run. `fetch-1.log` counts 1 request to the fake WeatherAPI and has `fetch: weatherapi point <code>: HTTP 403, code 2008` and `failed, 0 of 77 points`, with no retry. The chart is in `trend.md`.
- **Failed.** Run `C launch --run all-fail --scenario all-fail`. Exit 1, and the last line has `failed, 0 of 77 points`.
- **Lease.** On a `full` run, run `C fetch --run <id> --at 2026-12-13T00:10:00Z --unfinished-since 2026-12-13T00:00:01Z` (the 07:00 slot, with an attempt that has not finished). Exit 0, 0 requests to TMD, and from the TMD job the one line `fetch: no attempt for the slot 2026-12-13T00:00:00.000Z at 2026-12-13T00:10:00.000Z: attempt 1, started at 2026-12-13T00:00:01.000Z, has not finished`. The WeatherAPI job has runs of its own, so it still fetches its 77 Points. The Dashboard Image's button stays as it was.
- **Proof.** `fetch-<n>.log` per fetch, the `hourly_fetch_run` rows and the `point_hour by day` line from `C doctor`, and a `drive` recipe after the fetch.

## Gotchas

- A fetch at the default clock lands in the same slot as the launch fetch, as a later attempt of it. After an `ok` attempt it calls nothing. WeatherAPI's attempt is `ok` at launch in most scenarios, so a second fetch in the slot logs `fetch: weatherapi no attempt ... it has every point`.
- A Point's `fetched_at` in `point_fetch` is when its last TMD answer arrived, and `point_hour` has no such column. The page judges a Point by its last fetch, and nothing deletes `point_hour` rows when a Point expires, so check the page for expiry (see `no-data-banner.md`), not the row count.
