# Technical Requirements Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Unknown (OQ-05) |
| **Reviewers** | Unknown (OQ-05) |
| **Version** | 0.1 |
| **Date** | 2026-12-13 |
| **Status** | Draft |
| **Derived from** | [SRS](srs.en.md) v0.2 (Draft) and [PRD](prd.en.md) v0.1 (Draft); the repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft. Also [ADR 0001](../adr/0001-compute-heat-index-with-nws.md), [`GLOSSARY.md`](../../GLOSSARY.md), the research notes in [`docs/research/`](../research/), and issues [#1](https://github.com/rawinan-soma/heat-health-dashboard/issues/1) to [#24](https://github.com/rawinan-soma/heat-health-dashboard/issues/24), mainly the first-version spec [#14](https://github.com/rawinan-soma/heat-health-dashboard/issues/14) and its tickets #15 to #24 |

> **This document answers "how will we build what the SRS requires".** It adds no requirements. Every design element cites an FR-nn, NFR-nn or interface in the SRS. Where the design work shows something missing or undecided, this version lists it as a provisional open question `OQ-TRD-n` (see "Open questions raised by this document" at the end); the final document set moves them into SRS §6.4, the only open-question register.

**Nothing is built yet.** `main` holds no application code, lockfile, Compose file or CI workflow. Every decision below comes from ADR 0001, a closed issue, or the owner's spec #14 and its tickets #15 to #24, and each row cites it. The repository `rawinan-soma/as-dashboard` is named by #1 and #14 as the model for CI, Compose, Cloudflare Tunnel, backup and runbook; where this document follows it, it says "as in as-dashboard", and the details are confirmed when #15 and #23 are built. Terms follow [`GLOSSARY.md`](../../GLOSSARY.md) and SRS §6.1.

## 1. Technical overview

The system is one SvelteKit application built with `adapter-node` and pnpm, shipped as one container image that runs as two Docker Compose services: `web`, which always runs and server-renders the single public page and `/health`, and `fetch`, a one-off job that a systemd timer starts at 06:00 and 18:00 Asia/Bangkok (TD-01, TD-08, TD-15). Both read and write one SQLite file in a Docker volume through drizzle-orm and better-sqlite3, in WAL mode, and both run additive migrations at start (TD-02, TD-03). The fetch job asks WeatherAPI.com's Free plan for today plus 2 forecast days for all 126 Points, retries only failed Points up to 3 times in the same hour, fills yesterday's history until it has 24 hours, and deletes forecast data older than 24 hours (TD-06, TD-07, TD-09, TD-10). No computed value is stored: the web server computes the Heat Index with the full NWS algorithm, the Daily Max, Province and National Heat Index and the Risk Level when it reads, and keeps the result in process memory until the latest fetch run changes (TD-04, TD-05). The map is an SVG choropleth drawn with d3-geo from a committed TopoJSON file, the trend is a hand-written SVG with d3-scale, and the page is styled with Tailwind v4 and daisyUI 5 in light mode only (TD-11 to TD-13). The page is public only through Cloudflare Tunnel; UptimeRobot checks `/health` every 5 minutes and emails the operator; the database is copied nightly with `sqlite3 .backup` (TD-15, TD-16, TD-18). CI runs type checks, lint, Vitest on a real SQLite file and Playwright on a real build, all with `TZ=UTC` and no API key, and pushes the image to GHCR only when they pass (TD-17).

## 2. System architecture

- **Pattern:** a monolith. One SvelteKit application holds the UI and all server logic; one image runs as two processes (the `web` server and the one-off `fetch` job) that share the same modules and one SQLite file (TD-01). The modules are the six of #14: Reference data, Heat index, Dashboard read model, Fetch job, HTTP routes and UI components.
- **Architecture diagram:**

![Architecture diagram](diagrams/architecture.png)

*Source: [`diagrams/architecture.drawio`](diagrams/architecture.drawio).*

- **Class diagram:** the modules and the interfaces #14 names for them. The data model (tables and columns) is owned by Backend Schema §1, so the diagram cites tables by name only.

![Class diagram: modules and interfaces](diagrams/class.png)

*Source: [`diagrams/class.drawio`](diagrams/class.drawio).*

- **End-to-end sequences:** one fetch attempt (FR-01 to FR-06), and a page read and a health check (FR-07 to FR-27).

![Sequence: one fetch attempt](diagrams/sequence-fetch.png)

*Source: [`diagrams/sequence-fetch.drawio`](diagrams/sequence-fetch.drawio).*

![Sequence: page and /health reads](diagrams/sequence-read.png)

*Source: [`diagrams/sequence-read.drawio`](diagrams/sequence-read.drawio).*

| Component | Responsibility | Technology | Supports FR / NFR | Owner |
|---|---|---|---|---|
| Cloudflare edge | Ends HTTPS for visitors and UptimeRobot on a subdomain of the as-dashboard domain; forwards through its own tunnel (#1) | Cloudflare (TD-15) | CI1, NFR-07 | System operator (OQ-06) |
| cloudflared | Carries the tunnel to the `web` service. Where it runs (a Compose service, as in as-dashboard, or a service of the LXC) is not decided: #14 and #23 list only `web` and `fetch` in Compose (OQ-TRD-9) | `cloudflared` (TD-15) | CI1, NFR-07 | System operator (OQ-06) |
| HTTP routes | `GET /`: server-renders the page from the view model. `GET /health`: answers 200 or 503 with a JSON body (§6) | SvelteKit routes on `adapter-node` (TD-01) | FR-13 to FR-24, FR-26, NFR-02, NFR-14 | Unknown (OQ-05) |
| UI components | Map with legend, tooltip, pin and highlight; national cards; forecast cards; trend chart; list of the most dangerous Provinces with the text alternative to the map; advice table (cards on phones); warning bar; footer with 1669. Thai copy only; Risk Level colours only for Risk Level; every badge names its Risk Level | Svelte components, d3-geo, d3-scale, Tailwind v4, daisyUI 5, Kanit, lucide (TD-11 to TD-13) | FR-13 to FR-23, FR-26, NFR-01, NFR-03, NFR-14, NFR-21 to NFR-23 | Unknown (OQ-05) |
| Dashboard read model | `loadDashboard(db, now)` returns the whole page's view model: the current set (FR-12), Daily Max per Point per `date_bkk`, Province Heat Index (Bangkok: highest of 50), National Heat Index (mean of unrounded values, then rounded), Risk Levels, maximum temperatures, forecast days, 5-day trend from history only, dangerous Provinces, the number of Provinces with no data, the data time and the warning-bar state (#14). It is the main test seam (TD-17) | TypeScript module on the server (language: OQ-TRD-1), drizzle queries (TD-03, TD-05) | FR-08 to FR-12, FR-15 to FR-18, FR-21, FR-22, FR-24, FR-27, NFR-02, NFR-08, NFR-15 | Unknown (OQ-05) |
| Read-model cache | Holds the last view model in process memory. On each request it looks up the latest fetch run of status `ok` or `partial` (a partial set is still the current set, #9); it recomputes when that run's id changed or when the cached set is older than 24 hours (#9, #14, #18) | In-process memory of the `web` service (TD-05) | FR-27, FR-05 (P3), NFR-02 | Unknown (OQ-05) |
| Heat index module | Pure functions with no I/O: Heat Index in °C from `temp_c` and `humidity` by the full NWS algorithm; half-up rounding to one decimal; Risk Level from the rounded value (#14, #16) | TypeScript module (TD-04) | FR-07, FR-08, FR-10, NFR-17 | Unknown (OQ-05) |
| Reference data | The 126 Points (`prov_code`, `iso`, `prov_th`, `dist_code`, `lat`, `lon`) and 77 Provinces as a JSON or TS file in the repository, imported from `data/thai_mueang_and_bkk_khet_coordinates.csv`; the simplified province TopoJSON. The database refers to a Point by `point_id` = `dist_code` (#9, #14, #16) | Files in the repository (TD-14, TD-11) | FR-01, FR-09, FR-13, NFR-20 | Unknown (OQ-05) |
| Clock | `now: () => Date`, passed to every server function that depends on time, so tests control it (#13, #14) | Function parameter (TD-17) | FR-05, FR-12, FR-22, FR-24, NFR-08, NFR-15 | Unknown (OQ-05) |
| Migrations | Apply the committed drizzle migrations when `web` and when `fetch` start; migrations only add (#9, #14, #15) | drizzle-kit migrations (TD-03) | NFR-19 | Unknown (OQ-05) |
| Fetch job | `runFetch({ db, weatherApi, now, slot, forecastDays })`, one call per attempt: forecast for every Point to request, history of yesterday for Points with fewer than 24 hours, expiry of forecast data older than 24 hours, one `fetch_run` record per attempt, per-Point errors to stdout (#14, #18, #20) | Node entry point of the same image, run as `docker compose run --rm fetch` (TD-01, TD-08, TD-09) | FR-01 to FR-06, NFR-04, NFR-12, NFR-18 | Unknown (OQ-05) |
| WeatherAPI client | HTTP adapter for `forecast.json` and `history.json` under `https://api.weatherapi.com/v1/` (the URL of the recorded samples); at most 10 requests a second; 429 waits as `Retry-After` says; 403 stops the attempt; a response with the wrong shape is a failed Point; the key is read from the environment and never printed (#14, #18) | `fetch` from the Node runtime or another HTTP client (OQ-TRD-1) (TD-09) | FR-01 to FR-04, NFR-04, NFR-05, §3.3 | Unknown (OQ-05) |
| SQLite database | One file in a Docker volume holding `forecast_hour`, `history_hour` and `fetch_run` (tables owned by the Backend Schema); WAL mode and a `busy_timeout`, so the `web` reader and the `fetch` writer do not block each other (#9, #14) | SQLite through better-sqlite3 (TD-02) | FR-04 to FR-06, FR-12, NFR-10, NFR-11, NFR-19 | System operator (OQ-06) |
| systemd timers | Start `fetch` at 06:00 and 18:00 Asia/Bangkok, with the timezone written in the unit (#14, #23); start the nightly backup (OQ-TRD-5) | systemd on the LXC (TD-08, TD-16) | FR-01, FR-03, NFR-08, NFR-10 | System operator (OQ-06) |
| Backup job | Copies the database nightly with `sqlite3 .backup` into a volume inside the LXC, which the vzdump snapshot includes (#1, #14, #23) | `sqlite3` CLI (TD-16) | NFR-10 | System operator (OQ-06) |
| UptimeRobot | Calls `/health` every 5 minutes and emails the operator on failure; the recipient is set in UptimeRobot only (#13) | UptimeRobot Free (TD-18) | FR-24, NFR-06, NFR-09 | System operator (OQ-06) |
| WeatherAPI.com | Upstream weather data, Free plan (#5) | External service (TD-07) | FR-01, FR-03, §3.3 | External |

## 3. Technology stack

No lockfile or package manifest exists yet. Sources give the major version of Tailwind (v4) and daisyUI (5) only. Every other version, the Node runtime, the base image and whether the code is TypeScript are not set by any source; once #15 creates the application, `pnpm-lock.yaml`, `package.json` and the image tags in the Compose file are the source of truth (OQ-TRD-1). This section does not give versions from memory.

| Layer | Technology and version | Why chosen | Requirement that depends on it |
|---|---|---|---|
| Frontend and server framework | SvelteKit with `@sveltejs/adapter-node` (#1, #14, #15). Version: OQ-TRD-1 | Decided in #1 and #14 (TD-01) | FR-13 to FR-24, NFR-02 |
| Language and runtime | Node (version: OQ-TRD-1). #9 and #14 say the reference data is "a JSON or TS file", and #14 names `svelte-check`; neither decides the language (OQ-TRD-1) | Required by `adapter-node` (TD-01) | All FRs |
| Package manager | pnpm (#1, #14). Version: OQ-TRD-1 | Decided in #1 (TD-01) | NFR-16 |
| Database | SQLite, one file in a Docker volume, WAL, `busy_timeout` (#1, #9, #14). `busy_timeout` value: OQ-TRD-8 | One host, small data, same file for web and fetch (TD-02) | FR-04 to FR-06, NFR-10, NFR-19 |
| Database access | `drizzle-orm` with `better-sqlite3`; migrations with `drizzle-kit` (#11, #14, #15). Versions: OQ-TRD-1 | Chosen over `node:sqlite` and bare better-sqlite3 in #11 (TD-03) | FR-04, FR-12, NFR-16, NFR-19 |
| Map | `d3-geo`, SVG choropleth from a TopoJSON file (#7, #14). Version: OQ-TRD-1 | No tiles, zoom or pan are needed (X5, X6) (TD-11) | FR-13, FR-14, FR-18, NFR-01 |
| Chart | `d3-scale`, hand-written SVG in Svelte, no chart library (#11, #14, #20). Version: OQ-TRD-1 | One line chart; the page is all SVG (TD-12) | FR-17, NFR-01 |
| UI styling | Tailwind CSS v4, daisyUI 5 with the project's own theme (#11, #14, #22) | Decided in #11 (TD-13) | SRS §3.1, NFR-21, NFR-23 |
| Font and icons | Kanit for the whole page with tabular figures; lucide line icons (#11, #14). Versions and how the font is served: OQ-TRD-1 | Decided in #11 (TD-13) | NFR-01, NFR-14 |
| Infra / Hosting | Docker Compose on a Proxmox LXC; one image, services `web` and `fetch`; systemd timers; Cloudflare Tunnel (#1, #14, #23). Image tags: OQ-TRD-1 | Same pattern as as-dashboard (TD-15) | CI1, NFR-07, NFR-08 |
| Container registry | GHCR (#1, #14) | Same pattern as as-dashboard (TD-15) | NFR-16 |
| Auth | None. The page is public and there is no login (X3) | No user classes need it (SRS §2.3) | NFR-07 |
| Monitoring | UptimeRobot Free plan, 5-minute checks, email (#13, #14) | Decided in #13 (TD-18) | FR-24, NFR-09 |
| Tests | Vitest on a temporary SQLite file; Playwright on Chromium, Firefox and WebKit with an iPhone profile; axe-core; Lighthouse by hand (#13, #14, #24). Versions: OQ-TRD-1 | Decided in #13 (TD-17) | NFR-01 to NFR-03, NFR-16 to NFR-18, NFR-21, NFR-22 |

> ⚠️ **Join province boundaries by `adm1_srcid`, never by `adm1_pcode`.** HDX changed `adm1_pcode` to a sequence number (`THA.001`), so a join on it puts every Province in the wrong place without an error (#4; `docs/research/thai-province-geojson.md`).

> ⚠️ **Until the Business trial ends (about 2026-12-20), the API key returns more forecast days and more history than the Free plan.** Tests and `pnpm smoke:fetch` run before then do not show Free behaviour. The code must request `days` = 1 + the setting and history for yesterday only, never more (#2, #14, OQ-14).

> ⚠️ **`history.json` with `dt=` today also answers 200 with data** (measured 2026-12-13). Request only yesterday, and accept a day only when all 24 hours are present (#2, #9).

> ⚠️ **Never use a fixed +7 offset.** `date_bkk` is worked out from the Asia/Bangkok zone of the timezone database when a row is written; CI runs with `TZ=UTC` to catch mistakes (#9, #13; NFR-15).

## 4. Technical decisions

TD-01 to TD-18 record decisions the repository owner made in ADR 0001, in closed issues or in the spec #14. This document only writes them down. TD-19 and TD-20 are proposals of this document for two points the SRS leaves to TRD §7 (FR-06, FR-24). **Every status is Proposed**, because no tech lead has approved this TRD and no source names one (OQ-05). Where an issue records no alternative, the Options column says so; this document does not invent alternatives. Every date is 2026-12-13, the day all the source issues were closed or written.

| ID | Decision | Options considered | Choice and reason | Requirements affected | Date | Status |
|---|---|---|---|---|---|---|
| TD-01 | Application shape | Not recorded: SvelteKit was agreed before #1 | One SvelteKit application with `adapter-node` and pnpm, one image, two Compose services: `web` (always on) and `fetch` (one-off, `docker compose run --rm fetch`) (#1, #14, #15). Reason: same pattern as as-dashboard; the fetch job reuses the read and write code. Accepted cost: the read-model cache lives in one `web` process; a second process would compute its own copy. | All FRs, NFR-02 | 2026-12-13 | Proposed |
| TD-02 | Database engine | Not recorded | SQLite, one file in a Docker volume, WAL mode with a `busy_timeout` (#1, #9, #14). Reason: one host, small data (hourly values for 126 Points), and the reader and writer are on the same machine. Accepted cost: one writer at a time; the database cannot be shared across hosts. | FR-04 to FR-06, NFR-10, NFR-19 | 2026-12-13 | Proposed |
| TD-03 | Database access and migrations | `node:sqlite`, better-sqlite3, drizzle (#11) | `drizzle-orm` on better-sqlite3; drizzle-kit migrations; both `web` and `fetch` run migrations at start; migrations only add, and a column the previous image still uses is never dropped or renamed within one deploy (#9, #11, #14). Reason: the as-dashboard pattern with SQLite in place of Postgres (#11). Accepted cost: removing a column takes two deploys. | FR-04, FR-12, NFR-16, NFR-19 | 2026-12-13 | Proposed |
| TD-04 | Heat Index source and rounding | The provider's `heatindex_c`; compute it ourselves (#6) | Compute the Heat Index with the full NWS algorithm from hourly `temp_c` and `humidity`; round the Daily Max Heat Index half-up to one decimal before classifying; store `heatindex_c` for checking only (ADR 0001, #6). Reason: the provider's formula is undocumented; TMD, whose values the Department of Health criteria rest on, uses NWS. Accepted cost: the project owns and tests the formula (NFR-17). | FR-04, FR-07, FR-08, FR-10, NFR-17 | 2026-12-13 | Proposed |
| TD-05 | Stored or computed aggregates | Store (materialize) the aggregates; compute when read (#9) | No table holds computed values. The `web` server computes on read and caches in process memory, keyed by the latest fetch run of status `ok` or `partial`, and drops the cache when the cached set is older than 24 hours (#9, #14). Reason: anything computed from a forecast falls under the 24-hour limit (C3). Accepted cost: the first request after each fetch run pays the computation (bounded by NFR-02). | FR-05, FR-27, NFR-02 | 2026-12-13 | Proposed |
| TD-06 | Forecast, history and run records | Questions in #9: how to keep forecast and history of the same day apart; whether history replaces forecast | Separate `forecast_hour` and `history_hour`; the current set is the forecast of the latest `scheduled_slot` under 24 hours old, a partial set counts, missing Points stay missing; the fetch job deletes forecast data older than 24 hours at every run; history is append-only with key `(point_id, time_epoch)` and kept without limit, reviewed at 1 GB; one `fetch_run` row per attempt, kept without limit (#9, #14). Reason: the provider's terms (C3) and the rule that missing data is shown as missing (P6). Accepted cost: two missed slots in a row empty the page (NFR-08). | FR-03 to FR-06, FR-12, FR-17, NFR-11 | 2026-12-13 | Proposed |
| TD-07 | Weather provider and plan | Starter plan with 3 forecast days; Free plan with 2; a second source (#5) | WeatherAPI.com Free plan, today plus 2 forecast days, the number of days a setting (#5). Reason: the account is on Free and 2 days meet the need. Accepted cost: one day fewer than the mockup; no fallback source (X8). | FR-01, FR-16, FR-25, NFR-04 | 2026-12-13 | Proposed |
| TD-08 | Fetch schedule and trigger | Once a day at 06:00 (#1); twice a day (#9) | A systemd timer on the LXC starts `docker compose run --rm fetch` at 06:00 and 18:00 Asia/Bangkok, with the timezone in the unit (#9, #14, #23). Reason: with a 24-hour limit, two slots let one slot fail without emptying the page. Accepted cost: about 378 calls a day instead of about 252 (NFR-04). What starts retry attempts 2 to 4: OQ-TRD-2. | FR-01, FR-03, NFR-08 | 2026-12-13 | Proposed |
| TD-09 | Fetch resilience | Not recorded | Up to 3 retries in the same hour, only for Points that failed, all in the same set (attempts 1 to 4); at most 10 requests a second; on 429 / 2012 wait as `Retry-After` says; on 403 / 2007 stop the attempt and record it as failed; a response with the wrong shape is a failed Point; per-Point errors go to stdout (#1, #9, #14, #18). Reason: recover from short provider failures without spending quota on Points that already succeeded (#9, #14). Accepted cost: worst case about 47% of the monthly quota (NFR-04). | FR-01, FR-02, FR-06, NFR-04, NFR-12 | 2026-12-13 | Proposed |
| TD-10 | Bangkok Points | Fetch only the 7 provider cells; fetch all 50 khet (#10) | Fetch all 50 Bangkok Points (#10, #14). Reason: the cell with the highest value changes every hour, and the cell assignment is undocumented. Accepted cost: about 3% of quota. | FR-01, FR-09, NFR-04 | 2026-12-13 | Proposed |
| TD-11 | Map and boundaries | Sources compared in #4: HDX COD-AB, geoBoundaries, Natural Earth, GADM and others | SVG choropleth with d3-geo, no basemap, tiles, zoom or pan; boundaries from HDX COD-AB `tha_admin1` simplified to 0.5% with the mapshaper command in `docs/research/thai-province-geojson.md`, about 78 KB (28 KB gzip), fields `prov_code`, `iso`, `name_th`, `name_en`, joined by `adm1_srcid` (#4, #7, #14, #16). Reason: CC BY-IGO allows public use with attribution, and the file has all 77 Provinces with Thai names. Accepted cost: an attribution line (C10). Whether the paths are drawn on the server or in the browser: OQ-TRD-6. | FR-13, FR-14, FR-18, FR-23, NFR-01, NFR-20 | 2026-12-13 | Proposed |
| TD-12 | Trend chart | A chart library; hand-written SVG (#11) | Hand-written SVG in Svelte with `d3-scale` for the axes (#11, #14, #20). Reason: one line chart, and the page is already SVG. Accepted cost: the project writes axis and accessibility code itself. | FR-17, NFR-01 | 2026-12-13 | Proposed |
| TD-13 | Styling and design system | Reuse the as-dashboard design system; design a new one from the mockup (#11) | New design system from the mockup: Tailwind v4 and daisyUI 5 with the project's own theme, Kanit with tabular figures, navy primary colour, Risk Level colours used only for Risk Level, dark text on the เตือนภัย and เฝ้าระวัง badges, lucide line icons, light mode only; colour values in `DESIGN.md`, a deliverable of #22 (#11, #14, #22). Accepted cost: colour values still open (OQ-12). | SRS §3.1, NFR-21, NFR-23 | 2026-12-13 | Proposed |
| TD-14 | Reference data | Database tables; files in the repository (#9) | Points and Provinces are a JSON or TS file in the repository; no table and no foreign key; the database stores `point_id` = `dist_code`; a test checks 126 Points, 77 Provinces, 50 Bangkok khet and every `prov_code` against the TopoJSON (#9, #14, #16). Reason: not recorded beyond the decision in #9. Accepted cost: a change to the Points needs a new image. | FR-01, FR-09, NFR-20 | 2026-12-13 | Proposed |
| TD-15 | Hosting, delivery and public access | Not recorded: the as-dashboard pattern was chosen in #1 | Docker Compose on a Proxmox LXC; CI builds the image and pushes it to GHCR; the operator deploys by hand with the runbook; the public reaches the page only through its own Cloudflare Tunnel on a subdomain of the as-dashboard domain (#1, #14, #23). Reason: the same pattern as as-dashboard, and no LXC port is opened (#14). Accepted cost: one host and no automatic deploy. | CI1, NFR-07, NFR-13, NFR-16 | 2026-12-13 | Proposed |
| TD-16 | Backup | Not recorded | Nightly `sqlite3 .backup` into a volume inside the LXC, included in the vzdump snapshot; the runbook covers restore (#1, #14, #23). Reason: the as-dashboard pattern (#1); history cannot be fetched again on the Free plan (C2). Accepted cost: the copy is on the same server as the original; the number kept and the restore test are open (OQ-27). What starts it: OQ-TRD-5. | NFR-10 | 2026-12-13 | Proposed |
| TD-17 | Test approach | Not recorded | Test what a module's users can see, at three seams: `loadDashboard(db, now)` on a real seeded SQLite file; `runFetch(...)` against a fake WeatherAPI HTTP server that answers with fixtures recorded from real responses; the page with Playwright on a real build. Plus table tests of the Heat index module and a reference-data test. Drizzle is not mocked; the clock is a parameter; CI runs with `TZ=UTC`; no coverage percentage and no screenshot tests (#13, #14). Reason: a test must fail when behaviour breaks and not when the code is refactored (#14). Accepted cost: no coverage figure to report. | NFR-15 to NFR-18, NFR-20 to NFR-22 | 2026-12-13 | Proposed |
| TD-18 | Health monitoring | Earlier rules in #13 (stale after 08:00 with no data for today), replaced in #9 | `/health` answers 503 when no forecast set exists, when the latest set is older than 13 hours, or when more than 10 Provinces have no data; otherwise 200 with a JSON body; UptimeRobot Free checks it every 5 minutes and emails the operator (#9, #13, #14, #15, #18). Reason: 13 hours means one slot was missed, so the operator hears of it before the page empties at 24 hours (#9). Accepted cost: alerts depend on one outside service (SRS §2.6). | FR-24, NFR-09 | 2026-12-13 | Proposed |
| TD-19 | Closing the `fetch_run` record of an interrupted attempt (FR-06 leaves it to TRD §7) | (a) insert the record at the start with status `failed`, an error saying the attempt did not finish and no end time, and update it at the end; (b) insert it only at the end, so an interrupted attempt leaves no record | **Proposed by this document, no source: (a).** Reason: an attempt killed midway still leaves a trace (NFR-12), and readers that look for runs of status `ok` or `partial` (TD-05) ignore it. Accepted cost: one extra write per attempt. | FR-06, FR-12, FR-27, NFR-12 | 2026-12-13 | Proposed |
| TD-20 | `/health` when the database cannot be read (FR-24 leaves it to TRD §7) | (a) answer 503 with an error in the body; (b) answer 500 from the framework's error handler | **Proposed by this document, no source: (a).** Reason: UptimeRobot alerts on any failure status, and an explicit 503 keeps one meaning for "unhealthy" (CI3). Accepted cost: none found. | FR-24, CI3 | 2026-12-13 | Proposed |

## 5. How each NFR is met

| NFR | Design approach | Component | Proof (per the Measure in the SRS) |
|---|---|---|---|
| NFR-01 page weight | All-SVG page with no chart or map library beyond `d3-geo` and `d3-scale`; TopoJSON simplified to about 28 KB gzip; one font family (TD-11 to TD-13). Where the map is drawn changes how much JavaScript ships (OQ-TRD-6) | UI components, Reference data | CI check sums gzip sizes of the built page's JavaScript and of all its resources, failing above 150 KB and 400 KB; the image is not pushed (#24). Tool: OQ-TRD-7 |
| NFR-02 server render time | Server rendering from the read model; aggregates cached per fetch run, so only the first request after a run computes (TD-05) | HTTP routes, Dashboard read model, Read-model cache | CI renders `/` against seeded data for all 126 Points and fails above 500 ms; the image is not pushed (#24). Method: OQ-TRD-7 |
| NFR-03 LCP | Server-rendered HTML; small page (NFR-01) | HTTP routes, UI components | Lighthouse by hand before each release that changes the UI, emulated Moto G Power on 4G, result in the GitHub Release (NFR-13) |
| NFR-04 provider quota and rate | Two slots a day; retries only for failed Points; history only for Points with fewer than 24 hours of yesterday; a rate limiter at 10 requests a second; 429 handling (TD-08, TD-09) | Fetch job, WeatherAPI client | A test against the fake server counts calls and their rate. The monthly sum from the fetch log needs call counts that the `fetch_run` columns of #9 do not hold (OQ-TRD-12) |
| NFR-05 API key out of repository and CI | Key read from the environment of the `fetch` container only, never logged; CI and tests use the fake server and recorded fixtures; the research samples hold no key (#14, #23) | WeatherAPI client, CI | Secret scan of the repository finds no key (tool: OQ-TRD-7); CI configuration has no WeatherAPI secret; fetch tests run with no network access to WeatherAPI |
| NFR-06 alert recipient out of repository | The recipient is set in UptimeRobot; the runbook names the setting, not the address (#13, #23) | UptimeRobot, runbook | Search of the repository finds no recipient address |
| NFR-07 public access only through the tunnel | Design of this document: the `web` port is not published on the LXC's public interface, so only the tunnel reaches it (TD-15). How cloudflared reaches `web` depends on where it runs (OQ-TRD-9) | cloudflared, Cloudflare edge | Scan of the host's public address from outside finds no open application port |
| NFR-08 one missed slot does not empty the page | Current set = latest slot under 24 hours old (TD-06); with slots 12 hours apart one missed slot leaves the previous set current; the warning bar appears only when no set is left | Dashboard read model, Clock | End-to-end test seeds fetch runs with controlled times and checks the page after one and after two missed slots |
| NFR-09 health checked every 5 minutes | UptimeRobot monitor on `/health`, email contact (TD-18) | UptimeRobot, HTTP routes | Monitor settings show 5 minutes and an email contact; a forced 503 produces an email (release checklist, #23) |
| NFR-10 nightly backup | `sqlite3 .backup` into a backup volume; #23 requires the copy to open even when taken while the database is written in the LXC; vzdump includes it (TD-16) | Backup job, systemd timers | Backup file dated last night opens with `sqlite3`, also when taken during a write (#23); the latest vzdump contains it; the runbook describes restore. Number kept: OQ-27 |
| NFR-11 history kept, reviewed at 1 GB | No delete path for `history_hour` or `fetch_run` (TD-06) | SQLite database, Fetch job | Query shows the oldest history day is the first day fetched; the runbook names the 1 GB review point |
| NFR-12 every fetch attempt traceable | One `fetch_run` per attempt, written at start and closed at end (TD-19); per-Point errors on stdout, which systemd sends to the journal | Fetch job, systemd timers | After a test run with forced failures: one record per attempt with the right status, one journal line per failed Point |
| NFR-13 release checks recorded | Runbook checklist: `pnpm smoke:fetch`, Lighthouse, manual accessibility check; results in the GitHub Release (#23) | Runbook | Each GitHub Release for a version that changes the UI or the fetch job has the three results |
| NFR-14 Thai only | All copy is Thai strings in the UI components; the footer wording of #12 verbatim; no outside links (FR-23) | UI components | End-to-end test lists visible text nodes and finds no other language beyond the allowed names |
| NFR-15 Asia/Bangkok days | `date_bkk` computed with the timezone database at write time; day grouping on `date_bkk`; clock injected (TD-06, TD-17) | Fetch job, Dashboard read model | CI with `TZ=UTC`; tests around midnight Asia/Bangkok; code search finds no fixed +7 |
| NFR-16 CI gates | CI runs `pnpm check`, `pnpm lint`, `pnpm test` and `pnpm test:e2e` and pushes to GHCR only when all pass (TD-15, TD-17) | CI | The workflow runs the four commands and pushes only on success |
| NFR-17 Heat Index evidence | Heat index module is pure and table-tested (TD-04, TD-17) | Heat index module, Dashboard read model | Six test groups pass in CI: SR 90-23 reference values per branch within ±0.01 °C with a source per row; the NWS table within ±0.6 °F; Phrae 35.8 °C at 79% → 59.5 °C; Risk Level boundaries and half-up rounding (32.95 → 33.0, 41.94 → 41.9, 41.95 → 42.0); Bangkok as highest of 50; National as mean of 77 |
| NFR-18 fetch tests without the real API | The WeatherAPI client is passed to `runFetch` as `weatherApi` (#14), so tests give it the fake server's address; fixtures from `docs/research/weatherapi-samples/`; Playwright global setup runs the real fetch entry point against the fake server into a temporary database (#13, #14) | Fetch job, WeatherAPI client | Tests for success, 3 retries, partial success, malformed responses, 429 and 403, incomplete history and expiry pass with no network access to WeatherAPI |
| NFR-19 additive migrations | Both services migrate at start; additive only; WAL and `busy_timeout` (TD-02, TD-03) | Migrations, SQLite database | Review of each migration; a test starts the old and the new image against one database (how in CI: OQ-TRD-7) |
| NFR-20 reference data checked | Reference data and TopoJSON in the repository (TD-11, TD-14) | Reference data | Test: 126 Points, 77 Provinces, 50 Bangkok khet, every `prov_code` matches an `adm1_srcid`, and the TopoJSON has 77 features (#16) |
| NFR-21 WCAG 2.2 AA | Semantic HTML, text badges, dark text on light badges, the map's information in the Province list or a text alternative, keyboard use for the list and the map (FR-26; OQ-22) | UI components | axe-core in Playwright on a large screen and at 360 px, with data and with the warning bar, no AA violation (#24); manual keyboard and VoiceOver or TalkBack check before release |
| NFR-22 phones and browsers | Grid layout for large screens, single column up to 760 px (#7, #14, #22) | UI components | Playwright on Chromium, Firefox and WebKit (iPhone profile) including 360 px: no horizontal scrolling, every section present |
| NFR-23 Risk Level never colour alone | Every badge renders the Risk Level name; badge colours from `DESIGN.md` checked for AA (TD-13) | UI components | End-to-end test reads each badge's text; axe-core contrast check passes |

## 6. API design

- **Style:** no public data API. The system serves one server-rendered HTML page and one JSON health endpoint, both without versioning. The page gets its data from the read model on the server, not from a JSON call (TD-01, TD-05).
- **Spec:** no OpenAPI file; the `/health` contract is #14 and FR-24. Error format: `/health` uses HTTP status as the signal (CI3). Pagination: not applicable.

| Method | Endpoint | Description | Auth / Role | Request | Response | FR |
|---|---|---|---|---|---|---|
| GET | `/` | The dashboard page, server-rendered from `loadDashboard(db, now)`: map, cards, forecast, trend, list, advice, warning bar, footer | None: General public, Public health staff (SRS §2.3) | None | HTML. With no current set the page shows the warning bar and every Province as "ไม่มีข้อมูล" (FR-22, #15) | FR-13 to FR-23, FR-26 |
| GET | `/health` | Data health for the uptime monitor | None: UptimeRobot (system actor, SRS §2.3) | None | 503 when no forecast set exists, the latest set is older than 13 hours, or more than 10 Provinces have no data; 503 when the database cannot be read (TD-20). Otherwise 200. The JSON body holds at least the time of the latest set and the number of Provinces with no data (#14, #18); field names: OQ-TRD-8; reference time for "older than 13 hours": OQ-TRD-4 | FR-24 |

## 7. Integration implementation

The contract for each interface is in SRS §3.3. This section covers implementation only.

| Interface (SRS §3.3) | Mechanism | Authentication | Retry / error handling | Frequency | Contact |
|---|---|---|---|---|---|
| WeatherAPI.com Forecast API | HTTPS `GET` from the WeatherAPI client in the `fetch` container, one call per Point, `days` = 1 + the forecast-days setting; the rate limiter keeps at most 10 calls a second | Account key from the container environment, never logged (NFR-05) | Failed Points retried up to 3 times in the same hour (TD-09; what starts the retries: OQ-TRD-2); 429 / 2012 waits for `Retry-After`; 403 / 2007 ends the attempt as failed; wrong shape or network error marks the Point failed and prints the error; per-request timeout: OQ-TRD-8 | 06:00 and 18:00 Asia/Bangkok, plus retries | None recorded |
| WeatherAPI.com History API | HTTPS `GET` from the same client, `dt` = yesterday (Asia/Bangkok), only for Points whose yesterday has fewer than 24 hours stored | Same key | A response with fewer than 24 hours is discarded and the next slot tries again; a day still incomplete after the 18:00 slot is lost on the Free plan (C2); same 429 / 403 handling | Every slot, until complete | None recorded |
| UptimeRobot (Free plan) | Inbound HTTPS `GET /health` through Cloudflare; the `web` service answers from the read model | None; the endpoint is public and holds no secret | The monitor retries and emails as configured in UptimeRobot; nothing in the application | Every 5 minutes | System operator (OQ-06) |
| OCHA HDX COD-AB Thailand `tha_admin1` | Downloaded once by hand, simplified with the mapshaper command in `docs/research/thai-province-geojson.md`, and the TopoJSON committed to the repository (#4, #16) | None | Not applicable at run time; the reference-data test catches a bad file (NFR-20) | Once; again only if the boundaries change | None recorded |
| Point reference file | The 126 rows of `data/thai_mueang_and_bkk_khet_coordinates.csv` imported into a JSON or TS file in the repository (#9, #16) | None | The reference-data test (NFR-20) | Once; again when Points change | Repository owner |

**Error cases the SRS leaves to this section:**

- **FR-06, the job stops before the attempt ends:** TD-19 (record written at start as failed with no end time, updated at the end).
- **FR-24, the server cannot read the database:** TD-20 (answer 503).

## 8. Security design

| Topic | Design | NFR |
|---|---|---|
| Authentication | None in the application: the page and `/health` are public and there is no login (X3). The operator works on the host by shell, outside the application (SRS §2.3) | NFR-07 |
| Authorization | None: no user writes anything through the application. The only inputs are the scheduled fetch and the operator's configuration | NFR-07 |
| Secret management | The WeatherAPI key lives only in the environment of the `fetch` container on the host and in the developer's own environment for `pnpm smoke:fetch`; it is never written to the repository, CI, research samples or logs, and the client never prints request URLs that contain it (#14, #23). CI holds no key. The alert recipient lives only in UptimeRobot. How the environment file is placed on the host: the runbook (#23) | NFR-05, NFR-06 |
| Encryption | In transit: HTTPS between visitors and Cloudflare, the Cloudflare Tunnel to the LXC, HTTPS to WeatherAPI.com (CI2). At rest: none; the database holds only public weather data and no personal data (FR-04; SRS §5.3) | NFR-07 |
| Exposure | Design of this document: the `web` port is not published on the LXC's public address; the tunnel is the only way in (TD-15; OQ-TRD-9) | NFR-07 |

Column-level personal data protection and row-level access are in Backend Schema §7; the system stores no personal data. Whether the page may use analytics or cookies is open (OQ-23).

## 9. Environments and deployment

| Environment | Purpose | Host | Data used |
|---|---|---|---|
| Developer machine | Development; `docker compose config` and a `fetch` run against the fake WeatherAPI (#23); `pnpm smoke:fetch` against the real API with the developer's key (#14) | The developer's computer | Recorded fixtures; one real Point for the smoke fetch (where it writes: OQ-TRD-10) |
| CI | The four gates and the budget checks before an image is pushed (#13, #24) | GitHub Actions runner, as in as-dashboard (OQ-TRD-7) | Recorded fixtures and seeded data; no key, no network call to WeatherAPI |
| Staging | Not applicable: no source has a staging environment | None | None |
| Production | Live public page | LXC on the operator's Proxmox server; host name, domain and subdomain come from the operator (#1) | Real WeatherAPI.com data |

- **Deployment diagram:**

![Deployment diagram](diagrams/deployment.png)

*Source: [`diagrams/deployment.drawio`](diagrams/deployment.drawio).*

- **Backup and restore:** nightly `sqlite3 .backup` into a backup volume inside the LXC; vzdump snapshots include it; the runbook describes restoring a backup (TD-16, #23). What starts the backup and when: OQ-TRD-5. How many are kept and how a restore is tested: OQ-27.

## 10. CI/CD

- **Pipeline:** CI runs with `TZ=UTC` (on every push and pull request, as in as-dashboard): `pnpm check` (svelte-check), `pnpm lint` (prettier and eslint), `pnpm test` (Vitest on a temporary SQLite file), `pnpm test:e2e` (Playwright on a real build, Chromium, Firefox and WebKit with an iPhone profile, axe-core), the JavaScript and page-weight budgets and the server-render check (#13, #14, #15, #24). The image is built and pushed to GHCR only when every step passes. As in as-dashboard, CI never deploys and holds no credential for the server (#1, #14; details confirmed in #15).
- **Branching:** `main` is the base branch. No source sets a branching or tagging rule, which commits publish an image, or how images are tagged (OQ-TRD-11).
- **Deploy:** by hand by the operator, following the runbook: pull the image from GHCR and run it with Docker Compose (#1, #14, #23). Both services migrate at start, and migrations only add, so an old `fetch` run and a new `web` can share the database during a deploy (TD-03). Rollback steps: OQ-TRD-11.
- **Before a production deploy:** for a version that changes the UI or the fetch job, the runbook checklist (`pnpm smoke:fetch`, Lighthouse, manual accessibility check) is done and recorded in that version's GitHub Release (NFR-13).

## 11. Monitoring and logging

| Metric / Log | Tool | Alert condition | Retention | NFR |
|---|---|---|---|---|
| `/health` status | UptimeRobot Free | 503 or no answer: email to the operator | As UptimeRobot keeps it | NFR-09 |
| Fetch attempts (slot, attempt, start, end, status, Point counts, error) | `fetch_run` table | None automatic; `/health` reflects the age and completeness of the latest set | Without limit (#9) | NFR-12, NFR-11 |
| Per-Point fetch errors | stdout of the `fetch` container, collected by the systemd journal | None automatic | Journal retention: OQ-TRD-8 | NFR-12 |
| Database file size | Checked by hand as the runbook says (#9) | Review the history retention above 1 GB | Not applicable | NFR-11 |
| Provider calls per day | Fetch log (NFR-04's Measure) | None | Without limit | NFR-04 (OQ-TRD-12) |
| Nightly backup | Backup file in the backup volume | None automatic; checked at release (#23) | OQ-27 | NFR-10 |

## 12. Testing strategy

NFR-16 sets no coverage percentage and leaves to the TRD the behaviours that must have tests. They are: the Heat Index formula, Risk Level classification and rounding, Province and National aggregation (Bangkok, missing Provinces), the choice of the current set and partial sets, forecast expiry, the warning bar, Provinces with no data, the trend from history only, fetch retries and errors, history fill, and the `/health` cases (#13, #14, #16 to #21).

| Level | Covers | Tool | Pass criteria |
|---|---|---|---|
| Unit (table tests) | Heat index module: SR 90-23 reference values per branch, the NWS table, the Phrae example, Risk Level boundaries and half-up rounding (FR-07, FR-08, FR-10). Reference data: counts and the TopoJSON join (NFR-20) | Vitest | All rows pass within ±0.01 °C (reference values) and ±0.6 °F (NWS table); every fixture row names its source (NFR-17) |
| Integration: read model | `loadDashboard(db, now)` on a real temporary SQLite file seeded by the test: Province Heat Index (Bangkok highest of 50), National Heat Index as the mean before rounding (with a case where the order matters), Provinces with no data left out of the mean (#19), Risk Levels, current-set choice, partial run, expired set not shown, warning bar, cache dropped on a new run or an expired set, forecast days per the setting, trend from history only with missing days, dangerous-Provinces list including an empty level, `date_bkk` under `TZ=UTC` (FR-08 to FR-12, FR-15 to FR-18, FR-22, FR-27) | Vitest, drizzle on better-sqlite3, not mocked | All pass in CI with `TZ=UTC` |
| Integration: fetch job | `runFetch(...)` against a fake WeatherAPI HTTP server answering with recorded fixtures, into a real SQLite file: success, success after retries, still failing after 3 retries, partial success, malformed response, 429, 403, history only for incomplete Points, incomplete history discarded, re-run makes no duplicate rows, expired forecast deleted, call count and rate (FR-01 to FR-06, NFR-04, NFR-18) | Vitest, fake HTTP server | All pass with no network access to WeatherAPI |
| Integration: `/health` | 503 with no set, with a set older than 13 hours, with more than 10 Provinces missing, when the database cannot be read (TD-20); 200 with the JSON body otherwise (FR-24) | Vitest or Playwright | Every case has a test (#18) |
| E2E | The page on a real build; global setup runs the real fetch entry point against the fake server into a temporary database, with `fetched_at` seeded: each Province path's colour against its Risk Level, tooltip, pin and unpin, highlight from the list, keyboard-only use, every Province's Risk Level in the accessibility tree, cards and forecast values, data time, trend points including a missing day, warning bar with every Province grey, section order at 360 px and on a large screen, no horizontal scroll at 360 px, footer lines and no links, advice table and phone cards, one and two missed slots (FR-13 to FR-23, FR-26, NFR-08, NFR-14, NFR-22, NFR-23). Screens and flows: App Flow | Playwright on Chromium, Firefox and WebKit (iPhone profile); DOM checks, no screenshots | All pass in CI |
| Accessibility | WCAG 2.2 AA on a large screen and at 360 px, with data and with the warning bar (NFR-21) | axe-core in Playwright; manual keyboard and VoiceOver or TalkBack before release | No AA violation; manual check recorded in the GitHub Release |
| Performance | Page weight and server render time in CI (NFR-01, NFR-02); LCP by hand before release (NFR-03) | CI checks (tools: OQ-TRD-7); Lighthouse | ≤ 150 KB JS gzip, ≤ 400 KB page gzip, ≤ 500 ms render with 126 Points; LCP ≤ 2.5 s on emulated Moto G Power over 4G |
| Load | Not applicable: no capacity requirement exists (OQ-24) | None | None |
| Security | No key in the repository or CI (NFR-05); no recipient address in the repository (NFR-06); no open port from outside (NFR-07) | Secret scan (tool: OQ-TRD-7); external port scan by hand | Per the Measures of NFR-05 to NFR-07 |
| Operations | `docker compose config` passes; `docker compose run --rm fetch` against the fake server writes data `web` can read; the timer units name Asia/Bangkok; the backup opens with `sqlite3` while `web` writes (#23); old and new image on one database (NFR-19) | Developer machine, by hand (#23) | All pass before the first deploy |
| Smoke | `pnpm smoke:fetch` calls the real API for one Point (#13, #14) | By hand before each release | The response has the expected shape; result in the GitHub Release |

## 13. Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-12-13 | Document-writer (AI agent) for the repository owner | First draft from SRS v0.2, ADR 0001 and issues #1 to #24. TD-01 to TD-20 (all Proposed); diagrams architecture, class, sequence-fetch, sequence-read and deployment; provisional open questions OQ-TRD-1 to OQ-TRD-12 for SRS §6.4. |

## Open questions raised by this document

These are provisional IDs. SRS §6.4 is the only open-question register; the final worker of the document set moves them there and replaces each `OQ-TRD-n` above with its final `OQ-nn`.

| ID | Question | Where it affects this TRD | Owner |
|---|---|---|---|
| OQ-TRD-1 | Which Node version, base image, language (TypeScript or JavaScript) and exact versions of SvelteKit, Svelte, adapter-node, pnpm, drizzle-orm, drizzle-kit, better-sqlite3, d3-geo, d3-scale, Kanit, lucide, Vitest, Playwright and axe-core are used, and how the Kanit font is served? Only Tailwind v4 and daisyUI 5 are given (#11). The lockfile from #15 can answer most of it. | §2, §3 | unnamed (tech lead) |
| OQ-TRD-2 | What starts retry attempts 2 to 4 within the hour, and how far apart are they: more timer firings, or one `fetch` container that loops and waits? How do the slot and the attempt number reach `runFetch`? | TD-08, TD-09, §7, sequence-fetch | unnamed (tech lead) |
| OQ-TRD-3 | How is the number of forecast days set (FR-25): an environment variable in the Compose file, a configuration file, or another way? What is it called? Both `web` (cards) and `fetch` (request) must read the same value. | §2, §7 | unnamed (tech lead) |
| OQ-TRD-4 | From which time are the ages measured: the 24-hour expiry and current-set limit (FR-05, FR-12, FR-27) and the 13-hour `/health` limit (FR-24)? The `scheduled_slot`, the row's `fetched_at` or the run's end can differ by up to an hour because of retries. | TD-05, TD-06, TD-18, §6, sequence-fetch | unnamed |
| OQ-TRD-5 | What starts the nightly backup (a systemd timer on the LXC running `sqlite3` in a container or on the host, or another way), at what time, and where does the `sqlite3` program come from? | TD-16, §9, deployment | unnamed (system operator) |
| OQ-TRD-6 | Is the map's SVG drawn on the server (the TopoJSON stays on the server and the page carries paths) or in the browser (the page downloads the TopoJSON and `d3-geo`)? NFR-01 counts the boundary file in the page weight, which suggests the second, but no source decides. | TD-11, NFR-01, NFR-02, NFR-03 | unnamed (tech lead) |
| OQ-TRD-7 | Which tools do the checks no source names: the secret scan (NFR-05), the gzip budget (NFR-01), the server-render timing (NFR-02), the old-and-new-image migration test (NFR-19)? Is CI GitHub Actions, as in as-dashboard? | §5, §9, §10, §12 | unnamed (tech lead) |
| OQ-TRD-8 | Implementation values no source sets: the SQLite `busy_timeout`, the per-request timeout to WeatherAPI, the field names of the `/health` JSON body, the `web` listening port, and the journal retention on the host. | §3, §6, §7, §11 | unnamed (tech lead) |
| OQ-TRD-9 | Where does `cloudflared` run: as a third Compose service, as in as-dashboard, or as a service of the LXC? #14 and #23 list only `web` and `fetch` in Compose. | §2, §8, architecture, deployment | unnamed (system operator) |
| OQ-TRD-10 | Does `pnpm smoke:fetch` write to a database, and if so which one? Run on the production host, a write would add a set that belongs to no scheduled slot. | §9, §12 | unnamed |
| OQ-TRD-11 | Which commits publish an image to GHCR, how images are tagged, and how the operator rolls back a deploy? | §10 | unnamed (system operator) |
| OQ-TRD-12 | NFR-04's Measure sums "the calls recorded per day in the fetch log", but the `fetch_run` columns of #9 and #14 hold the number of Points that returned data, not the number of calls (failed calls and 429 waits are not counted). Is a call count added, or is the Measure changed? | §5, §11; Backend Schema | unnamed |
