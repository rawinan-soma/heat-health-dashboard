---
name: verify
description: Drive the heat-health-dashboard web app the way a user does and capture proof. Builds the SvelteKit app, serves it on a disposable SQLite file filled by the real hourly fetch entry against a fake TMD and a fake WeatherAPI with a stopped clock, then drives the page in Chromium or Firefox (Risk Level map, its zoom to a Region, tooltips, the Province Ranking with highlight, pin and keyboard use, its dialog of all 77 Provinces, the level cards, the averages and hottest cards, the explanation dialogs, the trend chart with its Outlook, the chart of the Regions, banner, /health, the gzip size and WCAG 2.2 AA gates of #24) and saves screenshots, ARIA snapshots and JSON results. Also runs the production Compose project (web, the fetch container, the dashboard-image job from its own image, backup and restore) on disposable containers and volumes. Use it to confirm a change works in the real app, to reproduce a UI or data bug, or before opening a PR that touches the page, the fetch job, /health or the deploy files.
---

# Verify heat-health-dashboard

The user surface is one public Thai web page (`/`) and the `/health` endpoint. Behind them, the hourly fetch job (`src/lib/server/fetch/fetch-tmd.ts`) fills SQLite from TMD, and from WeatherAPI for the day after tomorrow (#87). This skill runs both for real, except that TMD and WeatherAPI are the local fakes in `src/lib/server/testing/fake-tmd.ts` and `fake-weatherapi.ts`.

Everything goes through one helper, `.claude/skills/verify/scripts/control.ts`. Run it from the repository root. Run it with no arguments to print its usage and the scenarios.

## Secrets: never a real API

- The helper fetches only through `runFetchTmdEntry` (`src/lib/server/testing/fetch-tmd-entry.ts`), which starts both fakes on random local ports and passes `TMD_BASE_URL`, `WEATHERAPI_BASE_URL`, a made-up token and a made-up key.
- The web server starts with a clean environment (`PATH`, `HOST`, `PORT`, `DATABASE_PATH`, `FORECAST_DAYS`, `FIXED_NOW`). It never sees the token or the key, even if your shell or `.env` has one.
- Never run `pnpm fetch:tmd` yourself for verification. Without `TMD_BASE_URL` and `WEATHERAPI_BASE_URL` it calls the real APIs.
- Never print, log or commit a TMD token or a WeatherAPI key. The evidence files hold only fake-API traffic.

## Launch

```sh
./.claude/skills/verify/scripts/control.ts launch --run demo
```

Launch does these steps in order:

1. Runs `pnpm build`. Add `--no-build` to reuse the current `build/` when nothing changed since the last build.
2. Copies `build/` into `.verify/<run>/build`, so a later rebuild never changes a running instance.
3. Starts `node .verify/<run>/build` on a free port (or `--port <n>`), on the empty database `.verify/<run>/heat-health.db`. The server applies the migrations when it starts.
4. Waits until `GET /` answers 200 with the page heading `สถานการณ์ดัชนีความร้อนและการแจ้งเตือนภัยสุขภาพ` (an `<h1>` with any attributes). Ready means the page renders, not only that the port is open.
5. Runs the real hourly fetch entry once against the fakes into the database the server already serves.

Launch prints the run as JSON: `url`, `pid`, the clock, the scenario, the fetch result and the evidence folder.

Options:

- `--scenario <name>` chooses what the fake TMD answers. `e2e` is the default. It is the pinned scenario of `tests/e2e/scenario.ts`: one Province per Risk Level and Narathiwat (`96`) failing with HTTP 500, so each attempt is `partial` with 76 Points. `full` gives every Point the recorded hours, so the run is `ok` with all 77 Points and every Province is `warning`, so the level cards read 77 at เตือนภัย and 0 at the others, every Province ties as the hottest, and the ranking is in Province order. `all-fail` makes every Point fail on every attempt. `expired` fetches 26 hours before the server's clock, so every Point has expired. `malformed` gives two Provinces an answer without a list of hours. `empty-hours` sends the hours from 12:00 tomorrow with `"data":[]`, as TMD did on 2026-12-21 (#81). `absurd-hour` gives Narathiwat 500 °C at 13:00 today, which the client leaves out (#89). `ten-missing` and `many-missing` fail 10 and 11 Provinces, so the slot has 67 or 66 Points: one sets the Data Time, the other does not. `three-provinces` lets only three Provinces answer, so the ranking has three rows. `chiang-mai-fails` and `evening` are later runs over `e2e` that must leave values alone (see `features/fetch-job.md`). `cool` keeps every Province below every Risk Level. `short-days` lacks hours of tomorrow (see `features/trend.md`) and `short-today` hours of today (see `features/national-cards.md`). `regions` gives each Region a level of its own, and ตะวันตก too few Provinces for a value (see `features/charts.md`). `trend` and `trend-few` fetch on five days, so the trend has a gap (see `features/trend.md`). `weatherapi-fails` is `e2e` with a WeatherAPI that refuses the key, so only the day after tomorrow has no data. `empty` runs no fetch, as on a first deploy. In every other scenario the fake WeatherAPI answers its recorded days for all 77 Points, which are cooler than TMD's.
- A scenario is an entry of `scenarios` in `control.ts`: `fetch` (the fake TMD's answer per request for an Asia/Bangkok day, or null for no fetch), `weatherApi` (the fake WeatherAPI's answer, its recorded days when not given), `expectFailure` (the fetch is meant to exit 1), `fetchesAt` (the instants launch fetches at, when `--fetch-at` is not given) and `pinned` (levels, tooltip texts, ranking, cards, chart of the Regions, Trend and Outlook that the recipes check). The recipes check the pins of the latest fetch's scenario.
- A slot is one hour and has at most three attempts. The fetch runs on a stopped clock that its waits move forward, so attempts minutes apart take seconds.
- `--forecast-days <n>` sets the server's `FORECAST_DAYS`, the days after today the page shows: 0, 1 or 2 (default 2, as in production). The fetch does not read it: TMD always gives its whole range.
- `--now <iso>` stops the server's clock (`FIXED_NOW`, read by `clockFromEnv` in `src/lib/server/clock.ts`). The default is `FETCHED_NOW` from `tests/e2e/database.ts`, 2026-12-13 08:00 Asia/Bangkok. `--live-clock` runs the server on the real clock instead.
- `--fetch-at <iso>` stops the fetch's clock. The default is `FETCH_AT` from `tests/e2e/database.ts`, 06:01 Asia/Bangkok on 2026-12-13, in the 06:00 slot. With `--live-clock` the default is the real clock. Pick another hour to make the values older than the server's "now": `2026-12-12T11:01:00Z` for a stale Data Time. `fetch --at` takes the same defaults.

A second fetch into a live run:

```sh
./.claude/skills/verify/scripts/control.ts fetch --run demo [--scenario all-fail] [--at <iso>] [--unfinished-since <iso>]
```

`--unfinished-since <iso>` first records the next attempt of the fetch's slot as started then, with no status, as a fetch job killed mid-attempt leaves it (see `fetch-lease` in `features/fetch-job.md`).

The Dashboard Image, made by the real `dashboard-image` job from the run's render page into the folder the run's server reads: on a node run the job entry writes `<run>/dashboard-image/`, and on a compose run `docker compose run --rm dashboard-image` writes the `images` volume (see `features/dashboard-image.md`):

```sh
./.claude/skills/verify/scripts/control.ts image --run demo [--url <url>]
```

The job runs on the run's clock: a run with a fixed clock passes its `FIXED_NOW` to the job, so the job judges the image's expiry at the same time as the server (a compose run passes it through `compose.verify.yaml`); a `--live-clock` run passes none. On a node run, `--url` points the job at another render page, for example one that does not answer, to see a failed render exit 1 and keep the image.

Several runs can live side by side. Each has its own port, build copy, database and evidence folder. `list` shows them.

## The production Compose project

`launch --target compose` runs `compose.yaml` instead of `node build`: it builds the app image and the `dashboard-image` job's image from this checkout, starts `web` in a disposable Compose project with `.claude/skills/verify/compose.verify.yaml` laid over it (web on `127.0.0.1:<port>`, cloudflared down), and runs each fetch as `docker compose run --rm fetch`, the command the systemd timer runs, against the fakes on the Docker bridge's gateway. `fetch`, `doctor` and every `drive` recipe work on it as on a node run. `backup --run <id>` runs `ops/backup.sh` while the database is written and `ops/restore.sh` into an emptied volume, and checks that the copy holds nothing from WeatherAPI and that a copy from before the switch to TMD is refused. `image --run <id>` runs `docker compose run --rm dashboard-image`, the command the systemd unit runs after each fetch job. `stop` takes the project down with its volumes and removes both images. See `features/deploy.md`.

The Compose calls get an environment built from nothing and the run's own `compose.env`, which holds only made-up values, so a real `.env`, or a `TMD_NWP_TOKEN` or `WEATHERAPI_KEY` in your shell, never reaches a container.

## Doctor

```sh
./.claude/skills/verify/scripts/control.ts doctor --run demo
```

Read-only. It checks that the recorded pid is alive and is `node .verify/<run>/build` (so the port is ours), that `GET /` answers 200 with the right `<title>`, prints `/health` with its status, problems, Data Time and missing Provinces, compares the commit the run was built from with the worktree's commit, and prints the `hourly_fetch_run` rows with the Points of the slot and of the attempt, its start time and its error, the `point_hour` Points and hours per day, the last fetches in `point_fetch`, and the `weatherapi_fetch_run` rows and `weatherapi_point_day` Points. It exits 1 when the instance is not worth driving. A `warn` on the build line means the code changed since launch. Launch a new run to verify the change.

## Drive

```sh
./.claude/skills/verify/scripts/control.ts drive <recipe> --run demo [--browser chromium|firefox] [--viewport 360x800] [prov codes...]
```

The browser context uses locale `th-TH` and time zone `Asia/Bangkok`, as `playwright.config.ts` does. The default viewport is 1280x900. WebKit cannot start on this machine, so the helper offers only Chromium and Firefox. CI still runs WebKit through `pnpm test:e2e`.

Recipes:

- `page` loads `/` and saves a full-page screenshot and an ARIA snapshot of `body`. It reports the title, every `role=alert` text, whether the page scrolls sideways (`overflowX`) and the bytes each resource took on the wire as `node build` serves them.
- `layout` loads `/` and checks the layout of #114 for the viewport width with `layoutProblems` from `tests/e2e/page-layout.ts`, the same rules as `tests/e2e/layout.test.ts`: at 760 px or less the parts stack in reading order with the level cards two by two, from 761 to 1179 px they sit on two columns, and at 1180 px or more on the wide grid. The legend is under the map at every width. It also checks that the page does not scroll sideways, the footer lines of #14, that the page has no link but the Dashboard Image download, the advice (a table on a wide screen, one card per level on a phone, word for word as `page-layout.ts` has it), and that the tooltip of each Province at the map's edges (`EDGE_PROVINCES`) stays inside the map. It saves `layout.png`, `advice.png`, `footer.png`, `tooltip-edge-<code>.png` and `layout.aria.yml`.
- `map` reads every `path[data-prov-code]`. It checks that there are 77 and that each fill equals the legend swatch of its `data-level`. In the `e2e` scenario it also checks the level of each Province in `expectedProvinces`. It saves a screenshot of `figure.map`.
- `tooltip [codes...]` clicks a point inside each Province (`pointInsideProvince` in `tests/e2e/province-point.ts`), reads the `role=tooltip` text and screenshots the map with the tooltip open. With no codes it uses the six Provinces of `expectedProvinces` in the `e2e` scenario, or `10` otherwise. In the `e2e` scenario it compares each text with the expected one.
- `zoom` chooses each Region in the map card's select and checks that the map keeps its size, that every Province of the Region is inside it and not faded, that the others are faded, and that a click on each Province of the Region opens a tooltip at the mouse and inside the map. It then checks the first Province of the ranking: its pin stays in its own Region, goes with another Region, and a press on its name there brings the whole country back. It saves `zoom-whole-country.png`, `zoom-<region>.png`, `zoom-<region>-pinned.png` and `zoom-back.png`.
- `provinces` reads the Province Ranking and compares it with the scenario's pinned lines, when it has any. It then drives the first Province of the ranking (or Bangkok): a click on its name and a second click, hover, click, mouse leave and a second click on the map, Tab with Enter, Space and Escape, and in Chromium three taps in a touch context. Each step checks the highlighted path, the tooltip and its `data-pinned`. Last, it checks that the hidden table gives every Province a level in the accessibility tree and that the map stays out of it. It saves `ranking-pinned.png`, `map-pinned.png`, `keyboard-pinned.png`, `touch-pinned.png` and `provinces.aria.yml`.
- `dialog` opens "ดูเพิ่มเติม" and checks its 77 rows (ranks from 1, hottest first, then the Provinces without data in Province order), runs axe-core on the open dialog, pins the last Province with Enter, and opens it again to check that Escape and the backdrop keep the pin and return the focus. With no data today it checks that there is no button. It saves `dialog.png`, `dialog-end.png`, `dialog-pinned.png` and `dialog.aria.yml`.
- `cards` loads `/` and reads the data-time line, the four level cards, the averages card and the hottest card, as whitespace-collapsed text. It compares them with the scenario's pinned cards, when it has any (`tests/e2e/scenario.ts`). In every scenario it checks that each badge names one of the six levels. It saves `cards.png` (the whole `main`) and `cards.aria.yml`.
- `explanations` pins the first Province of the ranking, then opens the dialog of every info button three times and closes it with `ปิด`, Escape and the backdrop. It compares each text with `tests/e2e/expected-explanations.ts`, for the run's `FORECAST_DAYS`, runs axe-core on each dialog, and checks that the dialog stays on the screen, the focus returns to the button and the pin stays. It saves `explanation-1.png` to `explanation-8.png`.
- `trend` reads the trend section: every marker's `data-date`, `data-value`, `data-level` and `data-source` (`trend` or `outlook`), the solid and dashed line counts, the day labels, the value under each day, today's highlight, the legend, the notes under it and the hidden table's rows. It checks each value label against its marker, today's Outlook value against the averages card, the number of Outlook days against the run's `FORECAST_DAYS`, the heading, that the highlight is on the first Outlook day and that no dashed line starts before yesterday (`dashedFrom` names the day each starts on), and compares the Trend days, and the Outlook with its notes, with the scenario's pinned ones, when it has them. It saves `trend.png` and `trend.aria.yml`.
- `charts` reads the chart of the Regions: each bar's label, value, level and colour, and the hidden table's rows. It checks that the table says what the bars show, that each bar has the colour of its level on the map, and that no label or value is wider than its bar's column. In the `e2e` and `regions` scenarios it compares the chart with the pinned values. It saves `regions.png` and `charts.aria.yml`.
- `health` requests `/health` and records the status and body. It does not judge them: compare them with `features/health.md`.
- `weight` loads `/` and gzips every resource the page loaded at level 9. It checks the budgets of #24: at most 150 KB of JavaScript and 400 KB in all (a KB is 1,000 bytes). Use it on a `full` run.
- `a11y [code]` loads `/`, pins the Province `code` from the Province Ranking with the keyboard when one is given, and runs axe-core with the WCAG 2.2 AA tags. It saves `a11y.png` and `a11y.aria.yml`. `violations` must be `[]`.

Each recipe prints a JSON summary and exits 1 when `ok` is false. The feature map in `features/` gives the full journeys and their expected results.

## Evidence

Every run keeps its proof in `.verify/<run>/evidence/` (gitignored):

- `server.log` is the server's stdout and stderr.
- `fetch-<n>.log` records each fetch: scenario, clock, exit code, request counts to the fakes, and the fetch entry's output.
- `<recipe>-<browser>-<viewport>/` holds `result.json` and the screenshots and ARIA snapshots of that recipe.

Proof standards:

- Drive the real user path: a page load, a mouse click on the map. Never call `loadDashboard` or query the database in place of looking at the page.
- Capture the action and the state it produced: the tooltip screenshot after the click, the `fetch-<n>.log` with the `hourly_fetch_run` row that `doctor` prints.
- Check the side effect next to what is visible. A fetch writes `hourly_fetch_run`, `point_hour` and `point_fetch` rows, and `weatherapi_fetch_run` and `weatherapi_point_day` rows. `doctor` shows the runs and the hours per day.
- The only mocks are the fake TMD and the fake WeatherAPI, at the production HTTP boundary. Nothing inside the app is replaced.
- Report the run id, recipe, browser and viewport with every artifact.

## Cleanup

```sh
./.claude/skills/verify/scripts/control.ts stop --run demo
```

`stop` sends SIGTERM to the process group of the recorded pid, only after checking that the pid is still this run's server. After 10 seconds it sends SIGKILL. It then deletes the build copy and the database files. It keeps `run.json` and `evidence/`. Never kill servers by name: `pnpm test:e2e` and other runs use `node build` too. Remove old evidence yourself with `rm -rf .verify/<run>` once nobody needs it. Stop every run you launched, failed attempts included.

## Gotchas

- Run the helper from the repository root of a worktree with dependencies installed (`pnpm install`). It imports the app's own TypeScript modules, through Node's type stripping. The supported Node is the one `package.json` engines names, `>=24 <25`, and CI uses Node 24. Node 22.18 or later also strips types and runs the helper, but it is outside the supported range: report the Node version with your evidence when you use it.
- `launch` without `--no-build` rewrites `build/`. `pnpm test:e2e` also builds into `build/`. Don't run both at once in one worktree. Running servers are not affected because each run serves its own copy.
- The e2e scenario's expected values are pinned numbers in `tests/e2e/scenario.ts`. If the map or tooltip recipe disagrees, the page or the scenario changed. Fix the cause. Never loosen the comparison.
- The `page` recipe's byte counts are what the browser received: Brotli or gzip for precompressed assets and plain HTML for the page. They are not a gzip budget: use the `weight` recipe for that.

## Extending it for the coming tickets

Add a scenario to `scenarios` or a recipe to `recipes` in `control.ts`, and a feature file to `features/`, in the same PR as the feature. Keep every new journey on the fakes.

- **#24 CI quality gates** are done. CI runs them as `pnpm test:gates` and its image publish job needs them. `weight` and `a11y` reproduce the size and accessibility gates here, and `pnpm test:gates render-time` the render time (see `features/quality-gates.md`). If the page fails a gate, fix the page. Never move the limit.

Point the user at `/maintain-verification-skill` to keep this skill and its feature map in line with the app as it changes.
