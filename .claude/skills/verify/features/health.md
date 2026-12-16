# Health endpoint

`/health` tells an uptime monitor whether the site has data worth showing. It answers 503 when there is no Forecast Set to show, when the latest set was fetched more than 13 hours ago (counted from its oldest fetch), or when more than 10 Provinces have no data today, a Province whose day lacks any hour from 10:00 to 18:00 included. Otherwise it answers 200. The JSON body is always `{status, problems, fetchedAt, missingProvinces}`: `status` is `ok` or `unavailable`, and `problems` lists `no-forecast`, `stale` and `missing-provinces` as they apply.

## Sub-features

- `health-ok` answers 200 with the time of the latest set and the count of Provinces without data.
- `health-no-forecast` answers 503 when no set is left to show.
- `health-stale` answers 503 when the latest set is older than 13 hours.
- `health-missing` answers 503 when more than 10 Provinces have no data.

## How to get to it (user POV)

- An uptime monitor requests `GET /health` every 5 minutes.

## Driving it with control.ts

Preconditions:

- The run each journey names. `C doctor` also prints `/health`.

- **OK.** Run `C drive health --run <baseline>`. `status` 200, body `{"status":"ok","problems":[],"fetchedAt":"2026-12-12T23:01:00.000Z","missingProvinces":1}`.
- **No forecast.** Run `C launch --run empty --scenario empty`, then `C drive health --run empty`. `status` 503, `problems` `["no-forecast","missing-provinces"]`, `fetchedAt` null, `missingProvinces` 77. The `all-fail` and `quota` runs answer the same.
- **Stale.** Run `C launch --run stale --fetch-at 2026-12-12T11:01:00Z` (18:01 the day before, 17 hours and 59 minutes before the server's clock; a fetch must start within a slot's hour), then `C drive health --run stale`. `status` 503, `problems` `["stale"]`, `missingProvinces` 1.
- **Missing.** Run `C launch --run many-missing --scenario many-missing`, then `C drive health --run many-missing`. `status` 503, `problems` `["missing-provinces"]`, `missingProvinces` 11. The `malformed` run, with 2 missing, answers 200.
- **Short days.** A `short-today` run answers 503 with `problems` `["missing-provinces"]`, `missingProvinces` 77 and the set's `fetchedAt`. A `short-days` run answers 200 with `missingProvinces` 1.
- **Proof.** `result.json` in `evidence/health-<browser>-1280x900/`.

## Gotchas

- The limits are inclusive: a set exactly 13 hours old or exactly 10 missing Provinces still answers 200. The unit tests in `src/lib/server/health.test.ts` pin those edges. Don't try to hit them through the clock flags.
- The `health` recipe always reports `ok: true`. Compare `status` and `body` with the journey yourself.
