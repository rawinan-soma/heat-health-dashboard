# Health endpoint

`/health` tells an uptime monitor whether the site has data to show: 200 with `{"status":"ok","fetchedAt":...}` when a Forecast Set exists, 503 with `{"status":"no-forecast"}` when none does.

## Sub-features

- `health-ok` answers 200 with the time of the Forecast Set on show.
- `health-no-forecast` answers 503 with no Forecast Set.

## How to get to it (user POV)

- An uptime monitor requests `GET /health` every 5 minutes.

## Driving it with control.ts

Preconditions:

- The baseline run for `health-ok`. A run with `--scenario empty` or `all-fail` for `health-no-forecast`.

- **OK.** Run `C drive health --run <id>`. `status` 200, `body.status` `ok`, `body.fetchedAt` `2026-12-13T05:00:00.000Z`.
- **No forecast.** Run `C drive health --run empty`. `status` 503, body `{"status":"no-forecast"}`.
- **Proof.** `result.json` in `evidence/health-<browser>-1280x900/`. `C doctor` also prints `/health`.

## Gotchas

- #18 changes the rules: 503 when the latest set is older than 13 hours or more than 10 Provinces lack data, and the body gains the count of Provinces without data. Update this file and the recipe with that ticket.
