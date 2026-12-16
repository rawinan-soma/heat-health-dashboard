---
name: verify
description: Drive the heat-health-dashboard web app the way a user does and capture proof. Builds the SvelteKit app, serves it on a disposable SQLite file filled by the real fetch entry against the fake WeatherAPI with a stopped clock, then drives the page in Chromium or Firefox (Risk Level map, tooltips, dangerous-Province lists with highlight, pin and keyboard use, national and forecast cards, the trend chart with its Outlook, banner, /health, the gzip size and WCAG 2.2 AA gates of #24) and saves screenshots, ARIA snapshots and JSON results. Also runs the production Compose project (web, the fetch container, the dashboard-image job from its own image, backup and restore) on disposable containers and volumes. Use it to confirm a change works in the real app, to reproduce a UI or data bug, or before opening a PR that touches the page, the fetch job, /health or the deploy files.
---

# Verify heat-health-dashboard

The user surface is one public Thai web page (`/`) and the `/health` endpoint. Behind them, the fetch job (`src/lib/server/fetch/main.ts`) fills SQLite from WeatherAPI. This skill runs both for real, except that WeatherAPI is the local fake in `src/lib/server/testing/fake-weatherapi.ts`.

Everything goes through one helper, `.claude/skills/verify/scripts/control.ts`. Run it from the repository root. Run it with no arguments to print its usage and the scenarios.

## Secrets: never the real WeatherAPI

- The helper fetches only through `runFetchEntry` (`src/lib/server/testing/fetch-entry.ts`). It starts the fake WeatherAPI on a random local port and passes `WEATHERAPI_BASE_URL` and the fake key `fake-weatherapi-key`.
- The web server starts with a clean environment (`PATH`, `HOST`, `PORT`, `DATABASE_PATH`, `FORECAST_DAYS`, `FIXED_NOW`). It never sees a key, even if your shell or `.env` has one.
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
4. Waits until `GET /` answers 200 with the page heading `ดัชนีความร้อนรายจังหวัด` (an `<h1>` with any attributes). Ready means the page renders, not only that the port is open.
5. Runs the real fetch entry once against the fake WeatherAPI, as the `fetch` service does in production, into the database the server already serves.

Launch prints the run as JSON: `url`, `pid`, the clock, the scenario, the fetch result and the evidence folder.

Options:

- `--scenario <name>` chooses what the fake WeatherAPI answers. `e2e` is the default. It is the pinned scenario of `tests/e2e/scenario.ts`: one Province per Risk Level and Narathiwat (`96`) failing with HTTP 500, so the run is `partial` with 76 points. Its pinned levels and tooltip texts are checked by the `map` and `tooltip` recipes. `full` gives every Point the recorded sample, so the run is `ok` with all 77 points and every Province is `warning`, which leaves both dangerous-Province lists empty. `all-fail` makes every Point fail on every attempt, so the slot ends `failed` and the page shows the no-data banner. `retry`, `rate-limit`, `rate-limit-stop`, `quota` and `malformed` cover the fetch job's retries and errors, `many-missing` fails 11 Provinces for `/health`, and `chiang-mai-missing` is a later partial set (see `features/fetch-job.md` and `features/health.md`). `short-days` answers forecasts whose days lack hours, so the second forecast card and Chonburi have no data, and `short-today` leaves every Province without data today (see `features/national-cards.md`). `trend` fetches on four days so the trend has four points and a gap, and `history-short` answers every history request with 13 hours, so no history is kept (see `features/trend.md`). `history-quota` answers every history request with HTTP 403 code 2007, so the attempt stops at the first one but stays `ok` for its complete set (see `features/fetch-job.md`). `empty` runs no fetch, as on a first deploy.
- A scenario's answer applies to a Point's forecast and its history alike, unless its `respond` reads the endpoint it is given (`rate-limit-stop`, `short-days`, `short-today`, `trend`, `trend-few`, `history-short` and `history-quota` do).
- A scenario is an entry of `scenarios` in `control.ts`: `respond` (the fake's answer per Point, per request count and per endpoint, or null for no fetch), `expectFailure` (the fetch is meant to exit 1), `fetchesAt` (the instants launch fetches at, when `--fetch-at` is not given) and `pinned` (levels, tooltip texts, national cards and trend the recipes check). The recipes check the pins of the latest fetch's scenario.
- A slot has at most four attempts, all starting within the hour after it, and a fetch outside that hour calls nothing. The fetch runs on a stopped clock that its waits move forward, so four attempts 15 minutes apart take seconds.
- `--forecast-days <n>` sets `FORECAST_DAYS`, the forecast days after today, for the server and the fetch (default 2, as in production). `--fetch-forecast-days <n>` gives the fetch another value, for example a server on 3 days over a set fetched for 2, so a configured day is missing from the set. `fetch --forecast-days <n>` sets it for that fetch only; otherwise a fetch keeps the run's last value.
- `--now <iso>` stops the server's clock (`FIXED_NOW`, read by `clockFromEnv` in `src/lib/server/clock.ts`). The default is `FETCHED_NOW` from `tests/e2e/database.ts`, 2026-12-13 12:00 Asia/Bangkok. `--live-clock` runs the server on the real clock instead.
- `--fetch-at <iso>` stops the fetch's clock. The default is `FETCH_AT` from `tests/e2e/database.ts`, 06:01 Asia/Bangkok on 2026-12-13, inside the 06:00 slot's hour. With `--live-clock` the default is the real clock, which makes no attempt outside a slot's hour. Pick another slot's hour to make a set older than the server's "now": `2026-12-11T23:01:00Z` for an expired set, `2026-12-12T11:01:00Z` for a stale one. `fetch --at` takes the same defaults.

A second fetch into a live run:

```sh
./.claude/skills/verify/scripts/control.ts fetch --run demo [--scenario all-fail] [--at <iso>] [--forecast-days <n>] [--unfinished-since <iso>]
```

`--unfinished-since <iso>` first records the next attempt of the fetch's slot as started then, with no status, as a fetch job killed mid-attempt leaves it (see `fetch-lease` in `features/fetch-job.md`).

The Dashboard Image, made by the real `dashboard-image` job from the run's render page into the folder the run's server reads: on a node run the job entry writes `<run>/dashboard-image/`, and on a compose run `docker compose run --rm dashboard-image` writes the `images` volume (see `features/dashboard-image.md`):

```sh
./.claude/skills/verify/scripts/control.ts image --run demo [--url <url>]
```

The job runs on the run's clock: a run with a fixed clock passes its `FIXED_NOW` to the job, so the job judges a Forecast Set's expiry at the same time as the server (a compose run passes it through `compose.verify.yaml`); a `--live-clock` run passes none. On a node run, `--url` points the job at another render page, for example one that does not answer, to see a failed render exit 1 and keep the image.

Several runs can live side by side. Each has its own port, build copy, database and evidence folder. `list` shows them.

## The production Compose project

`launch --target compose` runs `compose.yaml` instead of `node build`: it builds the app image and the `dashboard-image` job's image from this checkout, starts `web` in a disposable Compose project with `.claude/skills/verify/compose.verify.yaml` laid over it (web on `127.0.0.1:<port>`, cloudflared down), and runs each fetch as `docker compose run --rm fetch`, the command the systemd timer runs, against the fake WeatherAPI on the Docker bridge's gateway. `fetch`, `doctor` and every `drive` recipe work on it as on a node run. `backup --run <id>` runs `ops/backup.sh` while the database is written and `ops/restore.sh` into an emptied volume. `image --run <id>` runs `docker compose run --rm dashboard-image`, the command the systemd unit runs after each fetch job. `stop` takes the project down with its volumes and removes both images. See `features/deploy.md`.

The Compose calls get an environment built from nothing and the run's own `compose.env`, which holds only the fake key, so a real `.env` or `WEATHERAPI_KEY` in your shell never reaches a container.

## Doctor

```sh
./.claude/skills/verify/scripts/control.ts doctor --run demo
```

Read-only. It checks that the recorded pid is alive and is `node .verify/<run>/build` (so the port is ours), that `GET /` answers 200 with the right `<title>`, prints `/health` with its status, problems, set time and missing Provinces, compares the commit the run was built from with the worktree's commit, and prints the `fetch_run` rows with the points each attempt fetched, the Points whose history it kept, its start time and its error, and the `history_hour` Points and hours per day. It exits 1 when the instance is not worth driving. A `warn` on the build line means the code changed since launch. Launch a new run to verify the change.

## Drive

```sh
./.claude/skills/verify/scripts/control.ts drive <recipe> --run demo [--browser chromium|firefox] [--viewport 360x800] [prov codes...]
```

The browser context uses locale `th-TH` and time zone `Asia/Bangkok`, as `playwright.config.ts` does. The default viewport is 1280x900. WebKit cannot start on this machine, so the helper offers only Chromium and Firefox. CI still runs WebKit through `pnpm test:e2e`.

Recipes:

- `page` loads `/` and saves a full-page screenshot and an ARIA snapshot of `body`. It reports the title, every `role=alert` text, whether the page scrolls sideways (`overflowX`) and the bytes each resource took on the wire as `node build` serves them.
- `layout` loads `/` and checks the layout of #14 for the viewport width with `layoutProblems` from `tests/e2e/page-layout.ts`, the same rules as `tests/e2e/layout.test.ts`: the two national cards sit side by side, at 760 px or less the parts stack in reading order with the legend under the map, from 761 to 1023 px they sit on two columns, and at 1024 px or more on the four-column grid. It also checks that the page does not scroll sideways, the footer lines of #14, that the page has no link but the Dashboard Image download, the advice (a table on a wide screen, one card per level on a phone, word for word from the mockup), and that the tooltip of each Province at the map's edges (`EDGE_PROVINCES`) stays inside the map. It saves `layout.png`, `advice.png`, `footer.png`, `tooltip-edge-<code>.png` and `layout.aria.yml`.
- `map` reads every `path[data-prov-code]`. It checks that there are 77 and that each fill equals the legend swatch of its `data-level`. In the `e2e` scenario it also checks the level of each Province in `expectedProvinces`. It saves a screenshot of `figure.map`.
- `tooltip [codes...]` clicks a point inside each Province (`pointInsideProvince` in `tests/e2e/province-point.ts`), reads the `role=tooltip` text and screenshots the map with the tooltip open. With no codes it uses the six Provinces of `expectedProvinces` in the `e2e` scenario, or `10` otherwise. In the `e2e` scenario it compares each text with the expected one.
- `provinces` reads the dangerous-Province section and compares it with the scenario's pinned lines (`e2e`, `full`, `empty`). It then drives the first listed Province (or Bangkok): a click on its name and a second click, hover, click, mouse leave and a second click on the map, Tab with Enter, Space and Escape, and in Chromium three taps in a touch context. Each step checks the highlighted path, the tooltip and its `data-pinned`. Last, it checks that the hidden table gives every Province a level in the accessibility tree and that the map stays out of it. It saves `list-pinned.png`, `map-pinned.png`, `keyboard-pinned.png`, `touch-pinned.png` and `provinces.aria.yml`.
- `cards` loads `/` and reads the data time under the heading, the two today cards, the forecast heading and every forecast card, as whitespace-collapsed text. In the `e2e` scenario it compares them with `expectedNational` in `tests/e2e/scenario.ts`, for the run's `FORECAST_DAYS` and the latest fetch's, so a day past the set must read `ไม่มีข้อมูล`. In every scenario it checks that each badge names one of the six levels. It saves `cards.png` (the whole `main`) and `cards.aria.yml`.
- `trend` reads the trend section: every marker's `data-date`, `data-value`, `data-level` and `data-source` (`trend` or `outlook`), the solid and dashed line counts, the eight day labels, the value under each day, today's highlight, the legend and the hidden table's rows. It checks each value label against its marker, each Outlook value against today's card and the forecast cards, the heading, that the highlight is on the first Outlook day and that no dashed line starts before yesterday (`dashedFrom` names the day each starts on), and in the `trend` and `history-short` scenarios compares the Trend days with the pinned ones. It saves `trend.png` and `trend.aria.yml`.
- `health` requests `/health` and records the status and body. It does not judge them: compare them with `features/health.md`.
- `weight` loads `/` and gzips every resource the page loaded at level 9. It checks the budgets of #24: at most 150 KB of JavaScript and 400 KB in all (a KB is 1,000 bytes). Use it on a `full` run.
- `a11y [code]` loads `/`, pins the Province `code` from the dangerous-Province list with the keyboard when one is given, and runs axe-core with the WCAG 2.2 AA tags. It saves `a11y.png` and `a11y.aria.yml`. `violations` must be `[]`.

Each recipe prints a JSON summary and exits 1 when `ok` is false. The feature map in `features/` gives the full journeys and their expected results.

## Evidence

Every run keeps its proof in `.verify/<run>/evidence/` (gitignored):

- `server.log` is the server's stdout and stderr.
- `fetch-<n>.log` records each fetch: scenario, clock, exit code, request count to the fake, and the fetch entry's output.
- `<recipe>-<browser>-<viewport>/` holds `result.json` and the screenshots and ARIA snapshots of that recipe.

Proof standards:

- Drive the real user path: a page load, a mouse click on the map. Never call `loadDashboard` or query the database in place of looking at the page.
- Capture the action and the state it produced: the tooltip screenshot after the click, the `fetch-<n>.log` with the `fetch_run` row that `doctor` prints.
- Check the side effect next to what is visible. A fetch writes `fetch_run`, `forecast_hour` and `history_hour` rows. `doctor` shows the runs and the history per day.
- The only mock is the fake WeatherAPI, at the production HTTP boundary. Nothing inside the app is replaced.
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

Add a scenario to `scenarios` or a recipe to `recipes` in `control.ts`, and a feature file to `features/`, in the same PR as the feature. Keep every new journey on the fake WeatherAPI.

- **#24 CI quality gates** are done. CI runs them as `pnpm test:gates` and its image publish job needs them. `weight` and `a11y` reproduce the size and accessibility gates here, and `pnpm test:gates render-time` the render time (see `features/quality-gates.md`). If the page fails a gate, fix the page. Never move the limit.

Point the user at `/maintain-verification-skill` to keep this skill and its feature map in line with the app as it changes.
