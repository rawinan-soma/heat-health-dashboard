---
name: forecast-lifecycle
description: Exhaustive checks of heat-health-dashboard's forecast lifecycle on the real code. They run the real fetch job (runFetchJob, runFetch, the retry, 429 and 403 policy, and yesterday's history) under every WeatherAPI answer and every order of one or two jobs on a slot; the real read model (loadDashboard, its cache, latestForecastSet, the 5-day trend and healthOf) in every data state at every instant a rule turns; and the page reading SQLite while the fetch job commits between any two of its statements. Use when a change touches src/lib/server/fetch/policy.ts, run-fetch.ts, forecast-set.ts, dashboard.ts, health.ts, db/client.ts or the forecast_hour, history_hour and fetch_run tables, or when asked whether the slot can get more than 4 attempts, whether an expired forecast can show, whether history is asked twice or written short, whether the trend can show a forecast, whether the cache can go stale, what the page and /health show in a data state, or whether the page can see a half-written fetch.
---

# Forecast lifecycle

## What it promises

The fetch job (#18) fetches each Scheduled Slot (06:00 and 18:00 Asia/Bangkok) in at most four attempts, each started within the hour after the slot and 15 minutes after the previous attempt ended (`mayStartAttempt`, `nextAttemptAt` in `src/lib/server/fetch/policy.ts`). A retry asks only for the Points the slot's Forecast Set lacks. Requests start at most 10 a second (`requestDelayMs`). A 429 waits as Retry-After says, 1 s when it is missing, at most 5 times per attempt and never longer than 60 s; otherwise the attempt stops and leaves the rest to the next one (`nextPointStep`). A 403 code 2007 stops the attempt and the slot. Each attempt records `ok`, `partial` or `failed` for the set after it (`attemptStatus`), and its transaction deletes every expired set (`runFetch` in `run-fetch.ts`).

After its forecasts, an attempt that was not stopped asks yesterday's history (#20) of exactly the Points with fewer than 24 `history_hour` rows of that day, with the same pacing, 429 budget and 403 stop. It writes an answer only when it holds all 24 hours of the day, in the same transaction that finishes the Fetch Run, never twice (key `(point_id, time_epoch)`), and records the Points it wrote as `history_points`. History never changes an attempt's status or causes a retry: a 403 code 2007 in history ends the attempt and the slot, as any quota stop does, but the status still describes the set. The expiry delete never touches history.

The read model (`src/lib/server/dashboard.ts`, `forecast-set.ts`) shows the set of the latest slot whose oldest fetch is at most 24 hours old (`forecastExpiry` is the last instant it may show). A partial set shows its missing Provinces as no data and never falls back to an older set. From that one set the page shows, for today and each of the `FORECAST_DAYS` days after it, the National Heat Index (the mean of the unrounded Province Heat Indexes over the Provinces with a reading that day, rounded after) with its Risk Level and the mean of those Provinces' highest temperatures; a day with no reading in the set shows no data (#19). Today's Provinces at อันตรายมาก and at อันตราย are listed per level, the highest Province Heat Index first and, at the same value, in province-code order; a level no Province reaches has an empty list (#21). The trend (#20) shows the National Heat Index of each of the five days before today from `history_hour` alone, whether or not a set is on show, over the Provinces with history that day; a day without history, or with more than 10 Provinces lacking it (`MAX_MISSING_PROVINCES`, the owner's rule on PR #33), has no reading, even when a set holds forecast rows for it. The page reads the set, its hours and the history in one read transaction. The fetch-failed banner shows only when no set is left. The cache (`cacheHolds`) holds while no Fetch Run has finished, the day is the same and the set has not expired; history needs no input of its own, because only a finishing transaction writes it and the trend's days move only with the day. `/health` (`src/lib/server/health.ts`) answers 503 when there is no set, the set is over 13 hours old, or more than 10 Provinces have no reading.

The web process and the fetch job share one SQLite file in WAL mode, each on its own connection (`openDb` in `src/lib/server/db/client.ts`).

The harm if this breaks: the job spends the monthly WeatherAPI quota on extra attempts or requests, the page shows a forecast past the WeatherAPI terms, a Province shows another slot's reading or sits in the wrong dangerous-Province list, the trend shows a forecast as recorded history or loses history, the banner, a national card or `/health` lies about the data, or the page shows a state that never existed.

## What the checks prove

All checks run the real code on real SQLite (better-sqlite3), on a virtual clock. They never call WeatherAPI: the fetch job gets a fake `WeatherApi` object whose answers the explorer picks.

`src/lib/server/testing/schedules/slot-attempts.schedules.test.ts` runs the real `runFetchJob` through `slot-sim.ts`. The Point list is cut to two Points with `vi.mock`, so every path stays short; the job treats the list as data. For every path:

1. **One job, any answers.** The job starts at slot + 0, 30 min, 59 min 59 s, 60 min, 2 h or slot − 1 min, and every request answers a forecast or HTTP 500. 41 paths.
2. **One job, every answer kind.** In attempt 1 every request answers a forecast, HTTP 500, 403 code 2007, 429 without Retry-After or 429 with Retry-After 61 s; retries answer a forecast, HTTP 500 or 403. 2257 paths.
3. **A second job after the first ended.** The timer's job at slot + 0 and a restart or late manual run at slot + 59 min, by which time the first job is always done. The second job finds the attempts already made. 25 paths.
4. **History of yesterday, one job.** The job starts with no history of yesterday, one Point with all 24 hours of it, or one Point with 23; the other Point always has an older day recorded. In attempt 1 forecasts answer a forecast or HTTP 500 and each history request answers a complete day, a day of 23 hours, HTTP 500 or 403 code 2007; retries answer a forecast, and history a complete day, 23 hours or 403. 324 paths.
5. **History of yesterday, a second job.** The timer's job and a job at slot + 59 min; history answers a complete day or 23 hours. 57 paths.
6. **The 429 rule at its bounds.** `nextPointStep` for Retry-After missing, 0, 1, 999, 1000, 59 999, 60 000, 60 001 ms and one hour, with 0 to 7 earlier waits.

Rules checked on checks 1 to 5 (on 3 and 5, the per-slot rules and each job's own rules): at most 4 attempts, numbered 1 to n; each starts in [slot, slot + 1 h) and records a result; a retry starts at least 15 min after the job's previous attempt ended and never after `ok` or a quota stop; requests are at least 100 ms apart; a 429 is either waited on (at most a minute, at least its Retry-After, at most 5 times per attempt) or ends the attempt as a rate-limit stop; nothing is asked after a 403; the status is `failed` after a 403 on a forecast or with no Point, `ok` with every Point, `partial` otherwise; the set holds exactly the Points that got a forecast; a job stops only after `ok`, a quota stop, attempt 4, or when the next retry would start past the hour; a retry never asks for a Point already in the set; after each attempt no row is left of a set that had expired when the attempt finished, and every set that had not expired is whole. On checks 4 and 5 also: no forecast request follows a history request in an attempt; a history request is made only for a Point whose yesterday has fewer than 24 rows; no history is asked after a 403 on a forecast; a 403 in history ends the attempt and the slot but leaves the status to the set; an attempt that was not stopped asks history for exactly the Points still incomplete; `history_points` equals the complete answers; each Point ends with 24 rows of yesterday when some answer was complete and with its starting rows otherwise (a short or failed answer writes nothing, no hour twice); and the older recorded day keeps every row through the expiry delete. To test the delete, each path starts with three earlier sets: one expired already (36 h before the slot), one that expires at slot + 7 s, during the slot's attempts (24 h before), and one valid through the hour (12 h before).

`src/lib/server/testing/schedules/data-state.schedules.test.ts` checks `loadDashboard` (with 2 forecast days) and `healthOf` against `data-state.ts`, a second statement of the rules written from #14, #18 and #19 that reads the rows with plain SQL and shares no code with the read model except `heatIndexC`, the reference data and the types: it rounds and classifies the Risk Level with its own code, written from `GLOSSARY.md`, builds the trend from the `history_hour` rows alone, and builds the dangerous-Province lists from its own readings.

7. **Every data state.** Three slots (2026-04-13 18:00, 04-14 06:00 and 18:00 Asia/Bangkok), each with no set, a complete set, 10 or 11 Provinces missing, or a set completed by a retry 30 min later: 125 states. Each set holds 12:00 of the slot's day and the next two, a degree warmer each day, so a card that reads the wrong day differs. The first slot's sets are 8 °C cooler, so when one of them is on show no Province is at อันตราย or อันตรายมาก and some are normal; the other slots' sets reach both lists. Every state also holds history of 2026-04-08, 04-09, 04-11 (11 Provinces lacking, no point) and 04-12 (10 lacking, a point), so the trend windows of 04-14 and 04-15 have a missing day, a day past the bound, a day at it, and 04-13 and 04-14, which sets hold forecast rows for, without history. Each state is checked on one connection, so the cache carries over, at every instant a rule turns: each set's fetch + 13 h and + 13 h 1 s, + 24 h, + 24 h 1 ms, 500 ms and 1 s, Bangkok midnight − 1 ms and 0, and the newest fetch and 12 h later. 1900 checks. In 1076 of them the set on show has today but lacks a later forecast day (a set from the day before, or one shown after midnight), and in 1808 a trend day has forecast rows and no history. Every Risk Level and normal are reached, and in 16 checks both dangerous-Province lists are empty while Provinces have a reading. The test fails if any of these counts is zero.
8. **An attempt finishes between two requests.** From each of the 125 states, an attempt for the latest slot or a later one writes a complete set or one with 11 Provinces missing, or a retry fills the missing Provinces, together with its finished Fetch Run, the history of the slot's yesterday for the Points it got, and the delete of expired sets. The page is checked at the instant before, right after and the next instant. 5320 checks.

`src/lib/server/testing/schedules/reader-writer.schedules.test.ts` runs the real `runFetchJob` in a worker thread (`writer-worker.ts`) on its own connection to a WAL file, and the real `loadDashboard` on another connection in the test's thread. Before each statement the page runs outside a transaction, and before the first read inside one, the explorer decides whether the fetch job commits its next transaction first. Inside a read transaction SQLite takes its snapshot at the first read, so a commit before a later statement is invisible to it and would only repeat a state.

9. **Committed states only.** Each response equals what the rules give for some state committed during that request, and `/health` agrees with it. After the job ends, one more request must show the final state, so no cache may keep an older one. Each commit that writes `history_hour` must finish a Fetch Run, and the job must write some. Scenario: a complete set from 12 h earlier, an attempt that gets every other Point, and a retry that gets the rest; the page asks at slot + 1 min and slot + 20 min. 99 paths.
10. **The attempt that deletes the only set.** The only set was fetched at 2026-04-12 23:00:07 UTC; the job for the next slot starts at 2026-04-13 23:00 and the page asks at 23:00:05, with the job's clock a few seconds ahead, so its commit deletes the set the page may have picked. 10 paths.

Bounds and assumptions: two Points in the slot checks (126 in the others); in checks 4 and 5 retries never fail a forecast, to keep the paths few; at most two jobs; requests take no time; a job runs alone between two of its waits, which matches the code because SQLite calls are synchronous; the web process's clock is fixed per request and separate from the job's clock.

## Known findings

Each is pinned by a test named `(known finding)` that passes while the bug is there. When the code is fixed, that test fails with a message that starts "the finding is fixed": turn it into a test that the rule holds, and remove the finding here.

- **Two jobs on one slot make a fifth attempt.** A manual `docker compose run --rm fetch` while the timer's job waits between attempts (133 paths, 81 of them break the cap). Both jobs check the cap against their own last attempt, and `startRun` numbers the attempt from the count it reads later. Path: the timer job's attempt 1 at slot + 0 gets 1101 and not 1201 (`partial`); a manual job at slot + 5 min records attempt 2 (fails); the timer job records attempt 3 at slot + 15 min (fails); the manual job records attempt 4 at slot + 20 min (fails); the timer job checks attempt 3 + 1 = 4, passes, and records attempt 5 at slot + 30 min, which asks WeatherAPI again.
- **A set shows up to 999 ms past its expiry.** `setFetchedSince` compares whole seconds, so at `forecastExpiry` + 1 ms to + 999 ms the page and `/health` still show the set. Its test checks + 1, 500 and 999 ms (shown) and + 1 s (gone). Check 7 lets those instants pass through a 999 ms grace in `checkAt` and prints how many it met (248 of 1900); remove the grace when the finding is fixed.

Fixed: **the page could show a deleted set with every Province missing** (`latestForecastSet` and the hours read in two statements). #20 made `loadDashboard` read in one transaction, because the trend's history comes from the same commit as the forecast; check 10 now asserts every path shows a committed state.

## Run it

```sh
TZ=UTC pnpm vitest --run src/lib/server/testing/schedules --reporter=verbose
```

It is part of `pnpm test`, so CI runs it in the `check` job with no extra setup. It needs nothing but `pnpm install`: no Java, no database server, no network. It takes about 50 s of CPU, split over the test files that vitest runs in parallel. Each test prints its path or check count and, for a known finding, the shortest path, for example `one job, every answer kind: 2257 paths`.

A failure prints the rule it broke and the path, in the code's words:

```
the slot has 5 attempts, more than 4
path:
  1. a manual job starts at slot + 5 min
  2. timer job attempt 1 at slot + 0 min: 1101 answers a forecast
  ...
```

The attempt numbers in a path are each job's own count; the rule messages use the slot's recorded `attempt`.

## Tell a real bug from a modeling error

Replay the path by hand in the code it names before you believe it. It is a modeling error when the path needs something production cannot do: a WeatherAPI answer the client in `weatherapi.ts` never returns, a request that takes time when the check assumes none, or a rule in `data-state.ts` that #14 or #18 does not say. Fix the check, then run the mutants. It is a real bug when every step is something the real job, the real page or SQLite can do. Report it with the path; do not weaken the rule until it passes, and do not change product code in the same change unless asked.

A changed path count is not a failure, but look at why: a count that falls a lot can mean the scenario stopped exploring.

## Show the checks can fail

Run this after any change to the checks or to the covered code:

```sh
node .claude/skills/forecast-lifecycle/scripts/mutants.mjs
```

It breaks the real code one way at a time, runs the check that guards it, and restores the file. Pass words after the script to run only the mutants whose name contains them, for example `mutants.mjs history`; run them all before you move the coverage record. Every line must read `KILLED`: the check failed with the message of the rule that mutant breaks. `WRONG` means it failed for another reason, `SURVIVED` that it passed, `ERROR` that it did not run, and `MISSING` that the code no longer has the text the mutant edits: update the mutant to the new code. It refuses to start while a covered file has uncommitted changes, stops the running check and restores the file on Ctrl-C or SIGTERM (it awaits each check as a child process, so its signal handlers run), and fails if a covered file still differs from HEAD at the end. Only a SIGKILL can leave a mutant behind; `git diff src/lib/server` shows it. The thirty-five mutants: the cap lets a fifth attempt start, an attempt may start at exactly slot + 1 h, a quota stop leaves the slot to its retries, a retry starts after 14 min, an attempt waits on 429 a sixth time, a Retry-After of exactly 60 s stops the attempt, requests start 20 a second, an attempt keeps asking after 403, an attempt keeps the sets that have expired, a retry asks again for Points in the set, a quota-stopped attempt counts as partial, a set expires at fetch + 24 h instead of after it, a retry makes the set as new as its newest fetch, the cache ignores finished runs, the cache ignores expiry, the cache counts finished runs after computing, the National Heat Index averages rounded Province Heat Indexes, a Province without a reading counts as zero in the national means, the temperature card shows the highest Province temperature instead of the mean, a forecast day the set lacks shows today instead of no data, history is asked for a Point whose yesterday is complete, a history answer of 23 hours is kept, history is asked after a quota stop, a quota stop in history makes the attempt failed, the expiry delete removes history too, history is written in a transaction that finishes no Fetch Run, the page reads the dashboard in several statements, the trend comes from the Forecast Set on show when there is one, the trend ends today instead of yesterday, a trend day with 10 Provinces lacking history has no point, a trend day with 11 Provinces lacking history keeps its point, the dangerous-Province lists keep Province order instead of hottest first, a Province at อันตรายมาก is listed at อันตราย too, `/health` calls a set stale at exactly 13 h, and `/health` fails with exactly 10 Provinces missing. It takes about six minutes. The `--silent=true` flag keeps the paths that known-finding tests print out of the output, so they never count as the expected failure.

## How it works

`explore.ts` runs a scenario again and again; each run takes the next path through the scenario's `choose` calls, depth first, until every path has run. A failing run is reported as its path. With `collect` it keeps going and returns the shortest failing path, which the known-finding tests use.

`slot-sim.ts` gives each job a `Clock` and a `WeatherApi` that block on the simulator. When every running job is blocked, the simulator moves the virtual clock to the earliest wake-up; if two jobs are due at the same instant, the explorer picks the order. A request is due at once and its answer is a choice.

The reader-writer check stops the page before better-sqlite3 statements on the page's connection, by wrapping `Statement.prototype.all`, `get`, `run` and `iterate` in the test thread. It stops before every statement outside a transaction, and inside one only before the first read: from that read on, SQLite's WAL snapshot fixes what the transaction sees, so a commit later in it cannot change the page's answer, and stopping there would only multiply the paths. The fetch job runs in `writer-worker.ts`, which wraps its drizzle `db.transaction` so that after each commit the worker waits on shared memory (`writer-protocol.ts`) until the test lets it go on. The test waits with `Atomics.wait` too, so exactly one side runs at a time.

Everything lives under `src/lib/server/testing/`, which `.dockerignore` keeps out of the production image. Keep new helpers there too: anything else under `src/lib` ships in the image.

TLA+ would need Java and a model written by hand beside the code. These checks run on the code itself and need only the repo's own npm tools, so CI runs them on every push.

## Not covered

- The HTTP client in `weatherapi.ts` (parsing, Retry-After in HTTP-date form): `weatherapi.test.ts` and `run-fetch.test.ts` cover it with the fake server.
- The 10-a-second limit across two jobs: the account limit is shared, and the check holds each job to it alone.
- A job killed mid-attempt (its `fetch_run` row keeps a null status), real time drift between `nextAttemptAt` and the wake-up, two web processes, contention between two writers on `busy_timeout`, and the migrations at start (`db/client.test.ts`).
- The page's HTML and the map: the `verify` skill and the e2e tests drive them.

## Coverage record

Last confirmed against the code at commit `5aa83aa662a2455465e392d90af4fb2550d400fd` (the #20 branch after review: yesterday's history, the 5-day trend and its 10-Province bound). When any file below changed after that commit, read the change against the rules above, update the checks and the mutants, run both, and only then move this commit forward to the one you confirmed.

| Code                                          | Functions                                                                                                                                                                                                                                  | Checks                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `src/lib/server/fetch/policy.ts`              | `nextPointStep`, `requestDelayMs`, `attemptStatus`, `mayStartAttempt`, `nextAttemptAt`, the constants                                                                                                                                      | 1 to 4                                                   |
| `src/lib/server/fetch/run-fetch.ts`           | `runFetchJob`, `runFetch` (with its delete of expired sets and its history requests), `startRun`, `attemptsOf`, `pointsInSet`, `expiredSets`, `pointsWithCompleteHistory`, `hoursOf`                                                       | 1 to 5, 9, 10, known finding 1                           |
| `src/lib/server/forecast-set.ts`              | `forecastExpiry`, `forecastCutoff`, `latestForecastSet`, `setFetchedSince`                                                                                                                                                                 | 1 to 5 (through `expiredSets`), 7 to 10, known finding 2 |
| `src/lib/server/dashboard.ts`                 | `cacheHolds`, `loadDashboard`, `computeDashboard`, `dangerousProvinces`, `hottestPerProvince`, `provinceReading`, `nationalReading`, `trendReading`, `forecastDailyMax`, `historyDailyMax`, `hourColumns`, `dailyMaxByPoint`, `TREND_DAYS` | 7 to 10, known finding 2                                 |
| `src/lib/server/health.ts`                    | `healthOf`, `MAX_SET_AGE_MS`, `MAX_MISSING_PROVINCES`                                                                                                                                                                                      | 7 to 10                                                  |
| `src/lib/server/db/client.ts`, `db/schema.ts` | `openDb` (WAL), `forecast_hour`, `history_hour`, `fetch_run`                                                                                                                                                                               | 1 to 5, 7 to 10                                          |

## Extending it as #22 to #24 land

- **#22 Design system.** No state logic; nothing to add here.
- **#23 Deploy, systemd timer and backup.** `pnpm smoke:fetch` calls the real WeatherAPI with the key from the environment: never call it from these checks, from `pnpm test` or from CI, and never import the real client with a real base URL here; the checks use only the fake `WeatherApi` objects in this folder. The timer runs `docker compose run --rm fetch`, and systemd does not start a unit that is still running, but a manual run can overlap it: known finding 1 is then live. Fix it before the runbook documents manual runs, and turn its test into a passing rule. For `sqlite3 .backup` while the page reads and the job writes, add a third connection to the reader-writer check that copies the database between any two commits, and assert the copy opens and equals a committed state.
- **#24 CI gates.** No state logic. These checks add about 50 s of CPU (about 25 s of wall time) to `pnpm test` in the `check` job; if the gates push that job near its 20-minute timeout, move `src/lib/server/testing/schedules` to a job of its own rather than cutting scenarios.

When a rule is added, also add a mutant that breaks it, and run `node .claude/skills/forecast-lifecycle/scripts/mutants.mjs` to see it killed. To bring the checks back in line after changes that did not recheck them, use `/maintain-formal-verification-skill`.
