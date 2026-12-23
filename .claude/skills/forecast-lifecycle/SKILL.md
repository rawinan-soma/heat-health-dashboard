---
name: forecast-lifecycle
description: Exhaustive checks of heat-health-dashboard's forecast lifecycle on the real code. They run the real read model (loadDashboard, its cache, the 24 hours of each Point, the Data Time, the banner, the 5-day trend and healthOf) in every data state at every instant a rule turns; the page and the real /health route reading SQLite while the hourly TMD fetch commits between any two of their statements; and the real fetch job (runHourlyFetchJob with its TMD client and rate limiter) under every answer and every order of the jobs on a slot: its three attempts, its lease, its 61 s between two jobs' requests, the order in which it asks for the Points and how a fetch merges into the Current Forecast. The day after tomorrow, which WeatherAPI alone gives, is in the first two. Use when a change touches dashboard.ts, health.ts, src/routes/health/+server.ts, src/lib/server/bangkok-time.ts, db/client.ts, hourly-policy.ts, hourly-fetch.ts, rate-limit.ts, tmd.ts, weatherapi-fetch.ts, point-day.ts or the point_hour, point_fetch, hourly_fetch_run, weatherapi_point_day and weatherapi_fetch_run tables, or when asked whether a day that lacks an hour has a value, whether a slot can get more than 3 attempts, whether two jobs can run attempts of one slot at once or ask a Point twice, what an unfinished Fetch Run blocks, whether an expired Point can show, which Data Time shows, when the banner shows, whether the trend keeps the days of an expired Point, whether the cache can go stale, what the page and /health show in a data state, or whether the page or /health can see a half-written fetch.
---

# Forecast lifecycle

## What it promises

### What the page shows (#65)

The read model (`src/lib/server/dashboard.ts`) reads `point_hour`, `point_fetch` and `hourly_fetch_run`, and `weatherapi_point_day` and `weatherapi_fetch_run` for the day after tomorrow. A Point's forecast expires 24 hours after its last successful fetch, and still counts at that instant (`unexpiredPoints`). Today and each of the `FORECAST_DAYS` days after it (0 to 2) take values from unexpired Points only, so a Province whose Point failed keeps its values until then. The trend shows the five days before today from every hour kept, whatever the age of the Point. A Province's value comes from its one Point, for Bangkok Phra Nakhon khet, never from a row of another khet (#62). A Point's day counts when it holds every hour from 10:00 to 18:00 Asia/Bangkok (#63). Tomorrow alone, a day whose hours stop before 18:00 with none missing between its first and last also counts, as a Partial Day covered until its last hour, and the national reading of that day carries the earliest such hour (#82, ADR 0007). A day that counts has the highest Heat Index and the highest temperature of every hour it holds, and otherwise none. A newer fetch replaces only the hours it brings, so an evening fetch does not lower today's highest values.

The day after tomorrow comes from WeatherAPI alone (#87), and TMD never fills it, even with every hour. `weatherapi_point_day` holds one row per Point, only for a day that had every hour from 10:00 to 18:00. A row shows while its date is the day after tomorrow and until exactly 24 hours after its own fetch. The rows the job writes leave at midnight, before those 24 hours end, because their date is then tomorrow, so check 1 never reaches that edge and `dashboard.test.ts` covers it with a row of a later date. The banner, the Data Time, the latest Fetch Run, the missing Provinces and `/health` read TMD alone, so that day can have a value under the banner.

A day's National Heat Index is the mean of the unrounded Province Heat Indexes over the Provinces with a reading that day, rounded after, with its Risk Level and the mean of those Provinces' highest temperatures (#19). A trend day with more than 10 Provinces lacking a reading (`MAX_MISSING_PROVINCES`, the owner's rule on PR #33) has none. Today's Provinces with a reading are ranked, the highest Province Heat Index first and, at the same rounded value, in province-code order. Each is counted at its Risk Level, and the counts plus the Provinces without a reading are always 77 (#93). Each of the six Regions, in the order of `src/lib/reference/regions.ts`, has the mean of the unrounded Province Heat Indexes of its Provinces with a reading, rounded and classified after, and no value while fewer than half of its Provinces have one (#95).

The Data Time is the latest slot whose attempts together fetched at least 67 Points (`slot_points`), null before any did. It stays after every Point has expired. The banner shows only when no Point has an unexpired forecast. Unexpired Points whose days lack hours show no data without it. `/health` (`src/lib/server/health.ts`) answers 503 with no unexpired Point (`no-forecast`), when no slot ever had 67 Points (`no-data-time`), with a Data Time over 3 hours old (`stale`), or with more than 10 Provinces without a reading (`missing-provinces`). It names every cause that holds, in that order (#66). Its route (`src/routes/health/+server.ts`) takes every value from one `loadDashboard` call. The Dashboard also names the latest Fetch Run with a status (#48), which the Dashboard Image must match by id and slot, and `firstExpiry`, when the first value on the page, from TMD or WeatherAPI, expires.

Everything is read in one read transaction, the cache's key included (#36). The cache (`cacheHolds`) holds while no Fetch Run of either provider has finished, the day is the same and no Point or WeatherAPI value has expired since. Its key is the id of the latest finished run of each. That is enough because every value is written in the transaction that finishes a run, and runs finish in the order of their ids: an attempt that outlived its lease stores nothing. Checks 4 and 6 to 13 assert both.

The web process and the fetch job share one SQLite file in WAL mode, each on its own connection (`openDb` in `src/lib/server/db/client.ts`).

The harm if this breaks: the fetch job goes over TMD's 60 requests a minute or leaves out Points that answer, the page shows a forecast over 24 hours old as current or drops a Province that still has one, a Province is ranked or counted wrongly, a Region shows a mean over too few Provinces, the trend loses past days, the banner, a national card or `/health` lies about the data, or the page shows a state that never existed.

### The hourly TMD fetch (#64)

`pnpm fetch:tmd` fills the tables the page reads (#65). Its rules are in `src/lib/server/fetch/hourly-policy.ts`, the I/O in `hourly-fetch.ts`. A Scheduled Slot is the top of an Asia/Bangkok hour. It has at most three attempts, killed ones included. One starts only while no other holds the lease, at least five minutes after the last one ended, whichever job ran it, at minute 48 at the latest, and only when the slot still lacks a Point. An attempt asks TMD's range, then two requests for each missing Point, and sends nothing from 10 minutes after its start, the rate limit's wait included. `inAttemptOrder` starts each slot 10 Points after the slot before, and the attempts of a slot a third of the list apart, so a slow TMD does not leave out the same Points every hour. The client leaves out an hour with a temperature outside −50 to 60 °C or a humidity outside 0 to 100 %, as an hour TMD does not have (#89). A Point counts when all its requests succeed and hold at least one hour; otherwise it keeps its old values and age. HTTP 401 ends the job at once with exit code 1. Otherwise a job exits 1 only when its last attempt failed and is the slot's last (`jobFailed`). A job that wakes too late for its retry, with no attempt after its own, is therefore turned away and still exits 1 (the owner's decision in #68, ADR 0002). A 429 waits for Retry-After, or a minute, at most five times and only when the wait ends before the deadline. One transaction stores the hours, each Point's last fetch and the result. A fetched hour replaces the stored one and nothing is deleted. A past day keeps every hour it has, however few.

The WeatherAPI job (`weatherapi-fetch.ts`, #87) runs beside it in the same process, on the same rules of `hourly-policy.ts` and the same loop (`runSlotJob`), with Fetch Runs of its own. It differs in three things: an attempt sends nothing from 2 minutes after its start, a slot sends at most 134 requests (`MAX_SLOT_REQUESTS`, a killed attempt keeps its reservation), and each start deletes the values over 24 hours old.

| Slowest attempt, from its start                        | At minute 48 |
| ------------------------------------------------------ | ------------ |
| 10:00, no request starts any more                      | 58:00        |
| 10:30, the last one has timed out                      | 58:30        |
| 10:35, stored, after 5 s of waiting for the write lock | 58:35        |
| 12:00, the lease ends                                  | 60:00        |

So requests of two jobs are always at least 61 s apart, and a rate limiter inside each process is enough for TMD's 60 a minute. An attempt that outlived its lease stores nothing.

## What the checks prove

All checks run the real code on real SQLite (better-sqlite3), on a virtual clock. They never call TMD. In checks 3 to 5 the fetch job gets a fake `TmdApi`, and in checks 6 to 14 it has its real TMD client, and only `fetch` and the timer of the client's timeout are replaced.

`src/lib/server/testing/schedules/data-state.schedules.test.ts` checks `loadDashboard` (with 2 forecast days) and `healthOf` against `data-state.ts`, a second statement of the rules written from #19, #20, #21, #48, #60, #62, #63, #65, #66, #82, #87, #93 and #95. It reads the rows with plain SQL and shares no code with the read model except `heatIndexC`, the reference data and the types: it rounds and classifies the Risk Level with its own code, written from `GLOSSARY.md`, and adds up the Data Time from the Points each attempt fetched instead of reading `slot_points`.

1. **Every data state.** Three slots (2026-04-13 18:00, 04-14 06:00 and 18:00 Asia/Bangkok), each with no run, 77 Points, 67 or 66 Points over two attempts with three short days among them, 77 Points whose hours run from 18:00 to 07:00 two days on (an evening fetch), 77 Points that hold only 12:00 and 14:00, so no day counts, or only a Bangkok khet that is no longer a Point: 343 states. Beside them WeatherAPI gave all 77 Points 4 s before TMD did, all but 5 Points 20 minutes after the slot, or nothing, and it gave all 77 where TMD had only the old khet or no day that counts. A row of the old khet, hotter than every Point, is among WeatherAPI's too. A later slot overwrites only the hours it has, so Points of different ages show together. Three Provinces of a short slot have rows but lack one hour, 10:00, 13:00 or 18:00. One Point in three also holds 09:00 and another 19:00, the hottest hours of their days. The first slot is 8 °C cooler, so some Provinces are normal and both dangerous levels can have no Province. Every state also holds past days: 04-08, 04-09, 04-11 (11 Provinces lacking, no point) and 04-12 (10 lacking, a point). Each state is checked on one connection, so the cache carries over, at every instant a rule turns: each slot + 3 h and 1 ms later, each fetch of either provider + 24 h and 1 ms later, Bangkok midnight and 1 ms before, the newest fetch and 12 h later. 4760 checks. No instant is earlier than an hour before the last slot, so the 3-hour edge is checked on the last slot alone. The test fails unless it reaches each situation in `situations`: some Points expired while others show, unexpired Points with no value and no banner, tomorrow as a Partial Day, unexpired Points with no Data Time, a Data Time older than the latest run, the banner over a Data Time and a chart, the banner over a day after tomorrow with a value, a day after tomorrow without one though TMD holds it whole, a first expiry that is WeatherAPI's, each set of `/health` causes these states can give, every Risk Level, Regions with a value beside one without, every Region with a value while a Province has none, and no dangerous Province while others have values.
2. **An attempt finishes between two requests.** From each state built of no run, 77 Points, 66 Points, an evening fetch or the old khet, a later slot gets 77 or 66 Points, or a retry gets the Points its slot lacks or none. From the states with at most one slot, WeatherAPI answers for all 77 Points instead, and no Fetch Run of TMD changes. The page is checked at the instant before, right after and the next instant. 7436 checks.

`src/lib/server/testing/schedules/reader-writer.schedules.test.ts` runs the real `runHourlyFetchJob`, or `runWeatherApiJob`, in a worker thread (`writer-worker.ts`) on its own connection to a WAL file, and on another connection in the test's thread either the real `loadDashboard` or the real `/health` route handler. Each check below runs once each way. Before each statement the page or `/health` runs outside a transaction, and before the first read inside one, the explorer decides whether the fetch job commits its next transaction first. Inside a read transaction SQLite takes its snapshot at the first read, so a commit before a later statement is invisible to it and would only repeat a state.

3. **One read transaction.** A request that computes the Dashboard and one served from the cache each run every statement, the cache's key included, inside exactly one read transaction (#36). The commits in checks 4 and 5 fall only where a request reads outside a transaction or takes its snapshot, so a statement outside it could read another state, though no answer on those paths shows it.
4. **Committed states only.** Each page or `/health` response equals what the rules give for some state committed during that request, and one more request after the job ends answers the final state, so no cache keeps an older one. Each commit that changes a value or a Point's last fetch must finish a Fetch Run of its provider with a higher id. Three scenarios: an empty database, where an attempt gets every other Point and a retry the rest; and the same attempts over 77 Points fetched 2 h earlier, so `/health` answers 200 throughout; and the same with the WeatherAPI job over its own values of 2 h earlier.
5. **Old values expire as new ones come.** Every Point was fetched 24 h before. One request comes at the last instant before they expire and one 1 ms later, while the job of the next slot commits. `/health` must answer 503 before the commit and 200 after it, never a mix.

`src/lib/server/testing/schedules/hourly-attempts.schedules.test.ts` runs the real `runHourlyFetchJob` with the TMD client its entry builds (`tmdApiFromEnv`) and its rate limiter through `hourly-sim.ts`. The Point list is cut to two Points with `vi.mock`, so every path stays short; the job treats the list as data. A request that hangs lasts as long as the client's own timeout. Every path is checked against the rules above, stated a second time in `checkRules`: the attempts and their times, what each asks, the status, the Points and the error it records, why a job stops or is turned away, its exit code, the 61 s between requests of two jobs, and after each attempt the whole `point_hour` and `point_fetch` against the latest whole fetch of each hour. On every path the runs also finish in the order of their ids, which the page's cache relies on.

6. **One job, any answers.** It starts at the slot, at minute 38 (so its third attempt falls on minute 48 exactly), 1 ms later, at minute 48, 1 ms later, or 1 ms before the next slot. Every request answers hours or HTTP 500. 855 paths.
7. **One job, every answer kind.** In attempt 1 every request answers hours, HTTP 500, 401, or once a 429 without Retry-After or with one that ends at the deadline. In a retry every request answers hours, HTTP 500 or 401. 4503 paths.
8. **The slowest attempt.** A job starts at minute 48 and each request answers at once, hangs until the client's timeout or sends a 429 whose wait ends 1 ms before the deadline. The next slot's job follows. The end of every attempt plus SQLite's `busy_timeout` must leave 61 s before the next slot and stay inside the lease. The slowest attempt ends at 58:29.999, which is the deadline and one whole `REQUEST_TIMEOUT_MS`. 1031 paths.
9. **Several jobs.** The timer's job, a manual one at nine offsets and the next slot's job. Each attempt gets every Point, one or none, at 10 s a request. The test fails unless a job is turned away for each reason: busy, too soon, complete and no attempt left. 174 paths.
10. **A killed job.** A job that starts at minute 0, 36 or 48 is killed in any of its five requests. A manual job follows 1 ms before 12 min, at 12 min or at 20 min, and the next slot starts on time on every path. 190 paths.
11. **Merging.** Slots at 12:00, 19:00, 00:00 and 13:00. TMD's range starts at 08:00 or at the slot, and one Point is fetched or fails its first or second request on every attempt. Hours of the first day never change once it is over. 1296 paths.
12. **The 429 rule at its bounds.** `stepAfterProblem` for six Retry-After values, seven times left and 0 to 7 earlier waits.
13. **A late wake-up.** The timer's attempt ends at minute 43 with nothing, so its retry is due at minute 48 exactly, or at 43:40 with one Point, too late for a retry. The job wakes on time, or 1 ms, 5 s, 1 min or 5 min late. It is alone, or a manual job starts at minute 46, 48, 48:05 or 50 and gets every Point, one, none or is killed. The test fails unless the timer's job is turned away as busy, as complete, as too late after another job's attempt (exit 0) and as too late after its own (exit 1). 102 paths.

`src/lib/server/testing/schedules/hourly-order.schedules.test.ts` runs the same simulation with all 77 Points.

14. **No Point is left out for good.** Wherever 20 Points in a row hang on every request, and the others take 1 s a request, every other Point is fetched within two slots. When every request takes 12 s, every Point is fetched within any two slots, and at 29 s within any three. The forecast of a Point expires after 24 hours. The order depends only on the slot and the attempt, so the 77 places of the hanging Points and 77 first slots are every case.

Bounds and assumptions: two Points in checks 6 to 13 (77 in the others); in checks 6 to 14 at most four jobs, of which at most two are on one slot, and requests that take as long as their answer says; a job runs alone between two of its waits, which matches the code because SQLite calls are synchronous; the web process's clock is fixed per request and separate from the job's clock.

## Known findings

Each is pinned by a test named `(known finding)` that passes while the bug is there. When the code is fixed, that test fails with a message that starts "the finding is fixed": turn it into a test that the rule holds, and remove the finding here.

None open.

Fixed: **a slot that held only rows of old Bangkok khet hid the earlier set** (review of PR #70). The page now dates each Point by itself (#65), so rows of an old khet date nothing.

Fixed: **a set showed up to 999 ms past its expiry** (#35). `fetched_at` in whole seconds was compared with a cutoff rounded down. `point_fetch` keeps milliseconds, so check 1 tests a Point at exactly 24 h and 1 ms later.

Fixed: **two jobs on one slot made an attempt over the cap and asked a Point twice** (#34). Both jobs checked the cap against their own last attempt and `startRun` numbered the attempt from a count it read later; two jobs at the same instant both asked every Point. `startRun` checks the cap and the lease in its own transaction; checks 9, 10 and 13 assert the rules on every path.

Fixed: **the page could show a deleted set with every Province missing, and `/health` answer 503 for it** (#36: the set and its hours were read in two statements). `loadDashboard` reads in one transaction (#20), the cache's key included (check 3). Checks 4 and 5 fail on any path that shows a state no commit gives, through the page and the real `/health` route.

## Run it

```sh
TZ=UTC pnpm vitest --run src/lib/server/testing/schedules --reporter=verbose
```

It is part of `pnpm test`, so CI runs it in the `check` job with no extra setup. It needs nothing but `pnpm install`: no Java, no database server, no network. It takes about 115 s of wall time on 4 CPUs, most of it the data states, split over the test files that vitest runs in parallel. Each test prints its path or check count and, for a known finding, the shortest path, for example `hourly, every kind of answer: 4503 paths`.

A failure prints the rule it broke and the path, in the code's words:

```
the slot of 10:00:00 has 4 attempts, more than 3
path:
  1. job at 10:00:00 asks for the range: ok
  2. job at 10:00:00 asks for 1101 from 2026-12-16: ok
  ...
```

## Tell a real bug from a modeling error

Replay the path by hand in the code it names before you believe it. It is a modeling error when the path needs something production cannot do: an answer `tmd.ts` never returns, or a rule in `data-state.ts` that no ticket says. Fix the check, then run the mutants. It is a real bug when every step is something the real job, the real page or SQLite can do. Report it with the path; do not weaken the rule until it passes, and do not change product code in the same change unless asked.

A changed path count is not a failure, but look at why: a count that falls a lot can mean the scenario stopped exploring.

## Show the checks can fail

Run this after any change to the checks or to the covered code:

```sh
node .claude/skills/forecast-lifecycle/scripts/mutants.mjs
```

It breaks the real code one way at a time, runs the check that guards it, and restores the file. Pass words after the script to run only the mutants whose name contains them, for example `mutants.mjs trend`; run them all before you move the coverage record. Every line must read `KILLED`: the check failed with the message of the rule that mutant breaks. `WRONG` means it failed for another reason, `SURVIVED` that it passed, `ERROR` that it did not run, and `MISSING` that the code no longer has the text the mutant edits: update the mutant to the new code. It refuses to start while a covered file has uncommitted changes, stops the running check and restores the file on Ctrl-C or SIGTERM (it awaits each check as a child process, so its signal handlers run), and fails if a covered file still differs from HEAD at the end. Only a SIGKILL can leave a mutant behind; `git diff src/lib/server src/routes` shows it. The names in the script say what each mutant breaks. The whole set is 127 mutants and takes about 14 minutes. The `--silent=true` flag keeps the paths that known-finding tests print out of the output, so they never count as the expected failure.

The mutants of the hourly fetch are in `mutants-hourly.mjs`, 44 of the 127, and run in the same command. Their names start with `hourly:`, so `mutants.mjs hourly` runs them alone, in under two minutes. Each names the one test that must fail. The 22 of the day after tomorrow are in `mutants-weatherapi.mjs`, and `mutants.mjs weatherapi` runs them alone.

## How it works

`explore.ts` runs a scenario again and again; each run takes the next path through the scenario's `choose` calls, depth first, until every path has run. A failing run is reported as its path.

`hourly-sim.ts` gives each job a `Clock` that blocks on the simulator, and replaces `fetch` with one that blocks on it too. When every running job is blocked, the simulator moves the virtual clock to the earliest wake-up; if two jobs are due at the same instant, the explorer picks the order. The answer to a request is a choice, and so is the time it takes; a job can wake late, and an answer can be the death of its job.

The reader-writer check stops the page or `/health` before better-sqlite3 statements on the web process's connection, by wrapping `Statement.prototype.all`, `get`, `run` and `iterate` in the test thread. It stops before every statement outside a transaction, and inside one only before the first read: from that read on, SQLite's WAL snapshot fixes what the transaction sees, so a commit later in it cannot change the page's answer, and stopping there would only multiply the paths. The fetch job runs in `writer-worker.ts`, which wraps its drizzle `db.transaction` so that after each commit the worker waits on shared memory (`writer-protocol.ts`) until the test lets it go on. The test waits with `Atomics.wait` too, so exactly one side runs at a time.

Everything lives under `src/lib/server/testing/`, which `.dockerignore` keeps out of the production image. Keep new helpers there too: anything else under `src/lib` ships in the image.

TLA+ would need Java and a model written by hand beside the code. These checks run on the code itself and need only the repo's own npm tools, so CI runs them too. `.github/workflows/ci.yml` says when.

## Not covered

- Two web processes, contention between two writers on `busy_timeout` (two jobs in one thread never meet inside `startRun`'s transaction; SQLite's write lock serializes them in production), and the migrations at start, 0003 that drops the first WeatherAPI tables and 0004 that adds the new ones included (`db/client.test.ts`).
- The page's HTML and the map: the `verify` skill and the e2e tests drive them.
- The Dashboard Image's state from its metadata file (`dashboardImageStatus`, `imageOnShow` and `readImageMeta` in `src/lib/server/dashboard-image.ts`): `dashboard-image.test.ts` covers it on real SQLite, the 24-hour edge and unreadable metadata included and an image of the same run id in another slot (one mutant guards it), and the e2e tests run the real job.
- The 24-hour rule for the image files themselves: the `dashboard-image` job removes an image on which a value has expired, and leftover `.tmp` files (`src/jobs/dashboard-image.ts`). `tests/e2e/dashboard-image.test.ts` covers it by running the real job; no check or mutant here does.
- For the WeatherAPI job: its attempts under every order and answer. It shares `runSlotJob` and `hourly-policy.ts` with the TMD job, which checks 6 to 13 explore, and `weatherapi-fetch.test.ts` covers its own quota, deadline, lease, retry and deletion on all 77 Points. `fetch-tmd.test.ts` covers that TMD's rows, runs and exit code stay as they are however WeatherAPI fails. Mutants guard both.
- For the hourly fetch: the 60 requests a minute inside one job (two Points never reach it), TMD's answers over HTTP, the write that fails half-way, an attempt that outlives its lease, the entry's exit code, the token, and an hour with a value no weather has (two mutants guard it). `hourly-fetch.test.ts`, `fetch-tmd.test.ts`, `rate-limit.test.ts` and `tmd.test.ts` cover them on all 77 Points. Anything else that uses the TMD account at the same time, such as the smoke test, has a limiter of its own.

## Coverage record

Last confirmed against the code at commit `3fa8c058f74fa9faf3bd4e39d8cdeb32a2b2ce2a` (the Province Ranking and the counts per level, #93, with the TMD limits of #89; all 123 mutants killed, in two halves run side by side). When any file below changed after that commit, read the change against the rules above, update the checks and the mutants, run both, and only then move this commit forward to the one you confirmed.

| Code                                           | Functions                                                                                                                                                                                                                                                                             | Checks          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `src/lib/server/dashboard.ts`                  | `cacheHolds`, `loadDashboard`, `latestFinishedRun`, `latestWeatherApiRunId`, `latestDataTime`, `unexpiredPoints`, `weatherApiDay`, `expiriesOf`, `earliest`, `forecastAndTrend`, `levelCounts`, `provinceReading`, `nationalReading`, `trendReading`, `dailyMaxByPoint`, `TREND_DAYS` | 1 to 5          |
| `src/lib/server/point-day.ts`                  | `POINT_TTL_MS`, `MIDDAY_HOURS`, `LAST_MIDDAY_HOUR`, `highsOf`                                                                                                                                                                                                                         | 1 to 5          |
| `src/lib/server/bangkok-time.ts`               | `hourBkk` (1, 2); `hourlySlotAt`, `dateBkk` (6 to 14)                                                                                                                                                                                                                                 | 1, 2, 6 to 14   |
| `src/lib/server/health.ts`                     | `healthOf`, `MAX_DATA_AGE_MS`, `MAX_MISSING_PROVINCES`                                                                                                                                                                                                                                | 1 to 5          |
| `src/routes/health/+server.ts`                 | `GET`                                                                                                                                                                                                                                                                                 | 3 to 5          |
| `src/lib/server/db/client.ts`                  | `openDb` (WAL, and the write lock's wait for 8)                                                                                                                                                                                                                                       | 3 to 5, 8       |
| `src/lib/server/fetch/hourly-policy.ts`        | `stepAfterProblem`, `slotStatus`, `nextAttempt`, `isInWindow`, `holdsLease`, `inAttemptOrder`, `retryAt`, the constants                                                                                                                                                               | 6 to 14         |
| `src/lib/server/fetch/hourly-fetch.ts`         | `runHourlyFetchJob`, `runSlotJob`, `jobFailed`, `runAttempt`, `fetchPoints`, `asker`, `startRun`, `pointsOf`, `finishRun`, `errorSummary`                                                                                                                                             | 4 to 11, 13, 14 |
| `src/lib/server/fetch/tmd.ts`, `rate-limit.ts` | `planRequests`, `tmdApiFromEnv`, `createTmdApi`, `createRateLimiter` with a deadline                                                                                                                                                                                                  | 6 to 11, 13, 14 |
| `src/lib/server/fetch/weatherapi-fetch.ts`     | `runWeatherApiJob`, `runAttempt`, `fetchPoints`, `startRun`, `finishRun` (what it commits, and when)                                                                                                                                                                                  | 4               |
| `src/lib/server/fetch/request.ts`              | `getJson`, `retryAfterMs`, `NOT_SENT`, `malformed`, `isTempC`, `isHumidity`                                                                                                                                                                                                           | 6 to 11, 13, 14 |
| `src/lib/server/db/schema.ts`                  | `point_hour`, `point_fetch`, `hourly_fetch_run`, `weatherapi_point_day`, `weatherapi_fetch_run`                                                                                                                                                                                       | 1 to 11, 13, 14 |

## Rules for extending it

- **No real TMD or WeatherAPI.** `pnpm smoke:tmd`, `pnpm smoke:weatherapi` and `pnpm fetch:tmd` call the real ones with the token and the key from the environment: never call them from these checks, from `pnpm test` or from CI, and never import the real client with a real base URL here; the checks use only the fake `TmdApi` and `WeatherApi` in this folder, or the TMD client with `fetch` replaced.
- **The timer and manual runs (#23).** The timer runs `docker compose run --rm fetch`, and systemd does not start a unit that is still running, but a manual run can overlap it: check 9 shows the database rule (#34) keeps the cap and one attempt at a time without a process lock.
- **The backup (#23).** No check here covers it. For `sqlite3 .backup` while the page reads and the job writes, add a third connection to the reader-writer check that copies the database between any two commits, and assert the copy opens and equals a committed state.
- **CI time (#24).** These checks add about 115 s of wall time on 4 CPUs to `pnpm test` in the `check` job; if the gates push that job near its 20-minute timeout, move `src/lib/server/testing/schedules` to a job of its own rather than cutting scenarios.

When a rule is added, also add a mutant that breaks it, and run `node .claude/skills/forecast-lifecycle/scripts/mutants.mjs` to see it killed. To bring the checks back in line after changes that did not recheck them, use `/maintain-formal-verification-skill`.
