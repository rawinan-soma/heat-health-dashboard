# Health endpoint

`/health` tells an uptime monitor whether the site has data worth showing. It answers 503 when no Point has an unexpired forecast (`no-forecast`), when no slot ever had 67 Points (`no-data-time`), when the Data Time is more than 3 hours old (`stale`), or when more than 10 Provinces have no data today, a Province whose day lacks any hour from 10:00 to 18:00 included (`missing-provinces`). Otherwise it answers 200. The JSON body is always `{status, problems, dataTime, missingProvinces}`: `status` is `ok` or `unavailable`, and `problems` lists every cause that holds, in that order. It reads the same values as the page.

## Sub-features

- `health-ok` answers 200 with the Data Time and the count of Provinces without data.
- `health-no-forecast` answers 503 when no Point has an unexpired forecast, with the Data Time when there was one.
- `health-no-data-time` answers 503 when no slot ever had 67 Points.
- `health-stale` answers 503 when the Data Time is more than 3 hours old.
- `health-missing` answers 503 when more than 10 Provinces have no data.

## How to get to it (user POV)

- An uptime monitor requests `GET /health` every 5 minutes.

## Driving it with control.ts

Preconditions:

- The run each journey names. `C doctor` also prints `/health`.

- **OK.** Run `C drive health --run <baseline>`. `status` 200, body `{"status":"ok","problems":[],"dataTime":"2026-12-12T23:00:00.000Z","missingProvinces":1}`.
- **No forecast.** Run `C launch --run empty --scenario empty`, then `C drive health --run empty`. `status` 503, `problems` `["no-forecast","no-data-time","missing-provinces"]`, `dataTime` null, `missingProvinces` 77. An `all-fail` run answers the same. An `expired` run (see `no-data-banner.md`) answers `["no-forecast","stale","missing-provinces"]` with its old `dataTime`.
- **Stale.** Run `C launch --run stale --fetch-at 2026-12-12T11:01:00Z` (the 18:00 slot of the day before, 14 hours before the server's clock), then `C drive health --run stale`. `status` 503, `problems` `["stale"]`, `missingProvinces` 1.
- **Missing.** Run `C launch --run many-missing --scenario many-missing`, then `C drive health --run many-missing`. `status` 503, `problems` `["no-data-time","missing-provinces"]`, `dataTime` null, `missingProvinces` 11: 66 Points set no Data Time. A `ten-missing` run answers 200 with `missingProvinces` 10 and `dataTime` 23:00Z, and a `malformed` run 200 with 2.
- **Short days.** A `short-today` run answers 503 with `problems` `["missing-provinces"]`, `missingProvinces` 77 and the `dataTime`. A `short-days` run at the default clock answers 200 with `missingProvinces` 1. At `--now 2026-12-13T12:00:00Z`, the clock of the `national-cards.md` journey, its 06:00 Data Time is 13 hours old, so it answers 503 with `["stale"]`.
- **Proof.** `result.json` in `evidence/health-<browser>-1280x900/`.

## Gotchas

- The limits are inclusive: a Data Time exactly 3 hours old or exactly 10 missing Provinces still answers 200. The unit tests in `src/lib/server/health.test.ts` pin those edges. Don't try to hit them through the clock flags.
- The `health` recipe always reports `ok: true`. Compare `status` and `body` with the journey yourself.
