# heat-health-dashboard verification map

This directory is the maintained source for verifying what a user of heat-health-dashboard can see and do. Read this index before driving the app, then use the matching feature file as the recipe. `C` below stands for `./.claude/skills/verify/scripts/control.ts`, run from the repository root.

## Baseline preconditions

- A run launched with `C launch --run <id>` (scenario `e2e`, server clock 2026-12-13 08:00 Asia/Bangkok, fetch clock 06:01 the same day).
- `C doctor --run <id>` passes and shows the `hourly_fetch_run` rows of the 06:00 slot, each `partial` with 76 Points.
- Never drive an instance this verification did not launch.
- No real API is called. All data comes from the fake TMD and the fake WeatherAPI.

## Driving conventions

- Start every recipe from the baseline unless its preconditions name another scenario or clock.
- Prefer roles and accessible names (`role=alert`, `role=tooltip`, the list named `ระดับความเสี่ยง`) and the map's `data-prov-code`, `data-level` and `data-highlighted` attributes over coordinates.
- Run browser actions through `C drive <recipe>`. Use `--browser firefox` for a second engine. WebKit cannot start on this machine.
- Run another fetch through `C fetch --run <id>`, never through `pnpm fetch:tmd`.

## Proof and skip reporting

- Capture the user action and the resulting state: the screenshot after the click, not only the first load.
- UI proof is the recipe's `result.json` and its screenshot, plus an ARIA snapshot for page structure.
- Data proof pairs what the page shows with the `hourly_fetch_run` rows `C doctor` prints and the `fetch-<n>.log`.
- Record the run id, recipe, browser and viewport with every artifact.
- Do not report a journey as verified through another entry point than the one it names.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then has four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with control.ts` (starting with `Preconditions:`), and `Gotchas`.

## Features

- [Risk Level map](./province-map.md) covers the 77 coloured Provinces, the legend and the zoom to a Region.
- [Province tooltip](./province-tooltip.md) covers the tooltip a click or tap on a Province opens.
- [Province Ranking and map interaction](./province-ranking.md) covers the five hottest Provinces, the dialog of all 77, the highlight and pin from a name, pin and unpin on the map by mouse and touch, keyboard use and the hidden table a screen reader reads.
- [National cards](./national-cards.md) covers the data-time line under the page's name, the four level cards, the averages card and the hottest card.
- [Explanations](./explanations.md) covers the info buttons and their dialogs: the text of each, the three ways to close, the focus and the pin.
- [No-data banner](./no-data-banner.md) covers the page with no unexpired Point: first deploy, failed fetch, every Point expired.
- [Health endpoint](./health.md) covers `/health` for uptime monitoring: no unexpired forecast, no Data Time, a Data Time over 3 hours old, missing Provinces.
- [Trend](./trend.md) covers the National Heat Index chart: the 5-day Trend from the hours kept of past days (points, the gap of a day without them, labels and the table), then the Outlook of today and up to two days after it as a dashed line with hollow markers, the notes of a Partial Day and of WeatherAPI.com, the number of forecast days, the today highlight, the legend, and the dashes when every Point has expired.
- [Chart of the Regions](./charts.md) covers the chart of the Region Heat Index: the bars, the Region without a value, and the table a screen reader reads.
- [Layout, advice and footer](./layout.md) covers where each part sits at 360 px and on a wide screen, the Department of Health advice as a table or as cards, the footer lines, the absence of links, and tooltips at the map's edges.
- [Dashboard Image](./dashboard-image.md) covers the header button that downloads the JPG of the page and its disabled `ภาพยังไม่พร้อม` state, the download route and its 404, the render page `/dashboard-image`, and the job that photographs it, removes an image once a Point on it has expired and leaves a failed render's image in place.
- [Fetch job](./fetch-job.md) covers the hourly TMD fetch that fills the database as the page shows it: a failed Province keeps its values, an evening run keeps today's highest value, 66 and 67 Points, malformed answers, hours TMD sends empty, an hour with a value no weather has, a WeatherAPI that fails while TMD's data stays, and a manual run beside an unfinished attempt.
- [Deploy](./deploy.md) covers the production Compose project: the fetch container writing the volume web serves, a refused manual fetch, the backup while writing and the restore, a copy without WeatherAPI's values, the refused copy from before the switch to TMD, the timers and the secret scan.
- [Quality gates](./quality-gates.md) covers the CI gates of #24: the page's gzip size, the render time of `/` on all 77 Points and axe-core's WCAG 2.2 AA rules.
