---
name: verify
description: Drive the heat-health-dashboard web app the way a user does and capture proof. Builds the SvelteKit app, serves it on a disposable SQLite file filled by the real fetch entry against the fake WeatherAPI with a stopped clock, then drives the page in Chromium or Firefox (Risk Level map, tooltips, banner, /health) and saves screenshots, ARIA snapshots and JSON results. Use it to confirm a change works in the real app, to reproduce a UI or data bug, or before opening a PR that touches the page, the fetch job or /health.
---

# Verify heat-health-dashboard

The user surface is one public Thai web page (`/`) and the `/health` endpoint. Behind them, the fetch job (`src/lib/server/fetch/main.ts`) fills SQLite from WeatherAPI. This skill runs both for real, except that WeatherAPI is the local fake in `src/lib/server/testing/fake-weatherapi.ts`.

Everything goes through one helper, `.claude/skills/verify/scripts/control.ts`. Run it from the repository root. Run it with no arguments to print its usage and the scenarios.

## Secrets: never the real WeatherAPI

- The helper fetches only through `runFetchEntry` (`src/lib/server/testing/fetch-entry.ts`). It starts the fake WeatherAPI on a random local port and passes `WEATHERAPI_BASE_URL` and the fake key `fake-weatherapi-key`.
- The web server starts with a clean environment (`PATH`, `HOST`, `PORT`, `DATABASE_PATH`, `FIXED_NOW`). It never sees a key, even if your shell or `.env` has one.
- Never run `pnpm fetch` or `node src/lib/server/fetch/main.ts` yourself for verification. Without `WEATHERAPI_BASE_URL` it calls the real API.
- Never print, log or commit a WeatherAPI key. The evidence files hold only fake-API traffic.

## Launch

```sh
./.claude/skills/verify/scripts/control.ts launch --run demo
```

Launch does these steps in order:

1. Runs `pnpm build`. Add `--no-build` to reuse the current `build/` when nothing changed since the last build.
2. Copies `build/` into `.verify/<run>/build`, so a later rebuild never changes a running instance.
3. Starts `node .verify/<run>/build` on a free port (or `--port <n>`), on the empty database `.verify/<run>/heat-health.db`. The server applies the migrations when it starts.
4. Waits until `GET /` answers 200 with the page heading `ดัชนีความร้อนรายจังหวัด`. Ready means the page renders, not only that the port is open.
5. Runs the real fetch entry once against the fake WeatherAPI, as the `fetch` service does in production, into the database the server already serves.

Launch prints the run as JSON: `url`, `pid`, the clock, the scenario, the fetch result and the evidence folder.

Options:

- `--scenario <name>` chooses what the fake WeatherAPI answers. `e2e` is the default. It is the pinned scenario of `tests/e2e/scenario.ts`: one Province per Risk Level and Narathiwat (`96`) failing with HTTP 500, so the run is `partial` with 125 points. `all-fail` makes every Point fail, so the Fetch Run is `failed` and the page shows the no-data banner. `empty` runs no fetch, as on a first deploy.
- `--now <iso>` stops the server's clock (`FIXED_NOW`, read by `clockFromEnv` in `src/lib/server/clock.ts`). The default is `FETCHED_NOW` from `tests/e2e/database.ts`, 2026-12-13 12:00 Asia/Bangkok. `--live-clock` runs the server on the real clock instead.
- `--fetch-at <iso>` stops the fetch's clock at another instant than the server's. The default is the server's clock. Use it to make a Forecast Set older than the server's "now".

A second fetch into a live run:

```sh
./.claude/skills/verify/scripts/control.ts fetch --run demo [--scenario all-fail] [--at <iso>]
```

Several runs can live side by side. Each has its own port, build copy, database and evidence folder. `list` shows them.

## Doctor

```sh
./.claude/skills/verify/scripts/control.ts doctor --run demo
```

Read-only. It checks that the recorded pid is alive and is `node .verify/<run>/build` (so the port is ours), that `GET /` answers 200 with the right `<title>`, prints `/health`, compares the commit the run was built from with the worktree's commit, and prints the `fetch_run` rows. It exits 1 when the instance is not worth driving. A `warn` on the build line means the code changed since launch. Launch a new run to verify the change.

## Drive

```sh
./.claude/skills/verify/scripts/control.ts drive <recipe> --run demo [--browser chromium|firefox] [--viewport 360x800] [prov codes...]
```

The browser context uses locale `th-TH` and time zone `Asia/Bangkok`, as `playwright.config.ts` does. The default viewport is 1280x900. WebKit cannot start on this machine, so the helper offers only Chromium and Firefox. CI still runs WebKit through `pnpm test:e2e`.

Recipes:

- `page` loads `/` and saves a full-page screenshot and an ARIA snapshot of `body`. It reports the title, every `role=alert` text, whether the page scrolls sideways (`overflowX`) and the bytes each resource took on the wire as `node build` serves them.
- `map` reads every `path[data-prov-code]`. It checks that there are 77 and that each fill equals the legend swatch of its `data-level`. In the `e2e` scenario it also checks the level of each Province in `expectedProvinces`. It saves a screenshot of `figure.map`.
- `tooltip [codes...]` clicks a point inside each Province (`pointInsideProvince` in `tests/e2e/province-point.ts`), reads the `role=tooltip` text and screenshots the map with the tooltip open. With no codes it uses the six Provinces of `expectedProvinces` in the `e2e` scenario, or `10` otherwise. In the `e2e` scenario it compares each text with the expected one.
- `health` requests `/health` and records the status and body.

Each recipe prints a JSON summary and exits 1 when `ok` is false. The feature map in `features/` gives the full journeys and their expected results.

## Evidence

Every run keeps its proof in `.verify/<run>/evidence/` (gitignored):

- `server.log` is the server's stdout and stderr.
- `fetch-<n>.log` records each fetch: scenario, clock, exit code, request count to the fake, and the fetch entry's output.
- `<recipe>-<browser>-<viewport>/` holds `result.json` and the screenshots and ARIA snapshots of that recipe.

Proof standards:

- Drive the real user path: a page load, a mouse click on the map. Never call `loadDashboard` or query the database in place of looking at the page.
- Capture the action and the state it produced: the tooltip screenshot after the click, the `fetch-<n>.log` with the `fetch_run` row that `doctor` prints.
- Check the side effect next to what is visible. A fetch writes `fetch_run` and `forecast_hour` rows. `doctor` shows the runs.
- The only mock is the fake WeatherAPI, at the production HTTP boundary. Nothing inside the app is replaced.
- Report the run id, recipe, browser and viewport with every artifact.

## Cleanup

```sh
./.claude/skills/verify/scripts/control.ts stop --run demo
```

`stop` sends SIGTERM to the process group of the recorded pid, only after checking that the pid is still this run's server. After 10 seconds it sends SIGKILL. It then deletes the build copy and the database files. It keeps `run.json` and `evidence/`. Never kill servers by name: `pnpm test:e2e` and other runs use `node build` too. Remove old evidence yourself with `rm -rf .verify/<run>` once nobody needs it. Stop every run you launched, failed attempts included.

## Gotchas

- Run the helper from the repository root of a worktree with dependencies installed (`pnpm install`). It imports the app's own TypeScript modules, so it needs Node 22.18 or later for type stripping. CI uses Node 24.
- `launch` without `--no-build` rewrites `build/`. `pnpm test:e2e` also builds into `build/`. Don't run both at once in one worktree. Running servers are not affected because each run serves its own copy.
- The e2e scenario's expected values are pinned numbers in `tests/e2e/scenario.ts`. If the map or tooltip recipe disagrees, the page or the scenario changed. Fix the cause. Never loosen the comparison.
- The `page` recipe's byte counts are what the browser received: Brotli or gzip for precompressed assets and plain HTML for the page. They are not a gzip budget.

## Extending it for the coming tickets

Add a scenario to `scenarios` or a recipe to `recipes` in `control.ts`, and a feature file to `features/`, in the same PR as the feature. Keep every new journey on the fake WeatherAPI.

- **#18 retry, expiry, warning bar, `/health` rules.** Add fake answers to `FakeForecast` for HTTP 429 with `Retry-After` (code 2012), HTTP 403 (code 2007) and a Point that fails only on its first attempts. Expose each as a scenario. For expiry, launch with `--fetch-at` 25 hours before `--now` and drive `page` for the banner and grey Provinces. For `/health`, use `--fetch-at` 14 hours before `--now` and a scenario where 11 or more Provinces fail, and check 503 with the `health` recipe. Extend `doctor` to print the fields `/health` gains.
- **#19 national cards.** Add a `cards` recipe that reads the today card, the forecast cards and the data time under the heading by role and accessible name, and compares them with values pinned in the scenario. Forecast days come from `FORECAST_DAYS`. Pass it to the fetch through the `env` option of `runFetchEntry`.
- **#20 history chart.** The fake needs a `history.json` route. Fill five days with repeated `fetch --at <day>` calls, then add a `trend` recipe that counts the chart's points in the DOM, including a scenario with a missing day.
- **#21 dangerous provinces and map interaction.** Add a `provinces` recipe that clicks a name in the list and checks the highlighted path, taps a Province twice to pin and unpin the tooltip, and repeats with the keyboard only (`page.keyboard`). Save the ARIA snapshot to prove a screen reader reads every Province's level without the map.
- **#22 design system.** Drive `page` at `--viewport 360x800` and at 1280x900. Check section order in the ARIA snapshot, `overflowX: false` at 360 px, the footer lines, no links, and the advice table or cards. Add pinned expectations to a `layout` recipe if the snapshot is not enough.
- **#23 deploy.** Add a `launch --target compose` path that runs `docker compose up web` and `docker compose run --rm fetch` with `WEATHERAPI_BASE_URL` pointing at a fake started on the host. Keep the WeatherAPI key out of the compose environment. `pnpm smoke:fetch` calls the real API, so it is never part of this skill.
- **#24 CI quality gates.** Add an `a11y` recipe with `@axe-core/playwright` (WCAG 2.2 AA tags) at both viewports, in the `e2e` and `all-fail` scenarios. Measure the size budget as gzip of the built files, not with the `page` byte counts. Measure server render time with the full 126 Points against a run on the `e2e` scenario, and report how the number was taken.

Point the user at `/maintain-verification-skill` to keep this skill and its feature map in line with the app as it changes.
