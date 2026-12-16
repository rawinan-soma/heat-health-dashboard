# Technical Requirements Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Unknown (OQ-05) |
| **Reviewers** | Unknown (OQ-05) |
| **Version** | 0.4 |
| **Date** | 2026-12-17 |
| **Status** | Draft |
| **Derived from** | [SRS](srs.en.md) v0.5 (Draft) and [PRD](prd.en.md) v0.3 (Draft); the repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft. Also [ADR 0001](../adr/0001-compute-heat-index-with-nws.md), [`GLOSSARY.md`](../../GLOSSARY.md), the research notes in [`docs/research/`](../research/), and issues [#1](https://github.com/rawinan-soma/heat-health-dashboard/issues/1) to [#24](https://github.com/rawinan-soma/heat-health-dashboard/issues/24), mainly the first-version spec [#14](https://github.com/rawinan-soma/heat-health-dashboard/issues/14) and its tickets #15 to #24 |

> **This document answers "how will we build what the SRS requires".** It adds no requirements. Every design element cites an FR-nn, NFR-nn or interface in the SRS. Where the design work shows something missing or undecided, this document cites an open question in SRS §6.4, the only open-question register. OQ-28 to OQ-39 were raised by this document.

**Nothing is built yet.** `main` holds no application code, lockfile, Compose file or CI workflow. Every decision below comes from ADR 0001, an issue of the repository, or the owner's spec #14 and its tickets #15 to #24, and each row cites it. Most cited issues are closed; the map #1, the spec #14 and its tickets #15 to #24 are still open (2026-12-14). The repository `rawinan-soma/as-dashboard` is named by #1 and #14 as the model for CI, Compose, Cloudflare Tunnel, backup and runbook; where this document follows it, it says "as in as-dashboard", and the details are confirmed when #15 and #23 are built. Terms follow [`GLOSSARY.md`](../../GLOSSARY.md) and SRS §6.1.

## 1. Technical overview

The system is one SvelteKit application built with `adapter-node` and pnpm, shipped as one container image that runs as two Docker Compose services: `web`, which always runs and server-renders the single public page and `/health`, and `fetch`, a one-off job that a systemd timer starts every hour on the hour, Asia/Bangkok (TD-01, TD-08, TD-15). Both read and write one SQLite file in a Docker volume through drizzle-orm and better-sqlite3, in WAL mode, and both run additive migrations at start (TD-02, TD-03). The fetch job asks the TMD API for today and the next 2 days for all 77 Points, makes at most three attempts in the hour, and asks again only for the Points the slot still lacks (TD-08, TD-10; #64, #67). The old WeatherAPI.com job of TD-06, TD-07 and TD-09 runs only by hand until #68 removes it. No computed value is stored: the web server computes the Heat Index with the full NWS algorithm, the Daily Max, Province and National Heat Index and the Risk Level when it reads, and keeps the result in process memory until the latest fetch run changes (TD-04, TD-05). The map is an SVG choropleth drawn with d3-geo from a committed TopoJSON file, the trend is a hand-written SVG with d3-scale, and the page is styled with Tailwind v4 and daisyUI 5 in light mode only (TD-11 to TD-13). The page is public only through Cloudflare Tunnel; UptimeRobot checks `/health` every 5 minutes and emails the operator; the database is copied nightly with `sqlite3 .backup` (TD-15, TD-16, TD-18). CI runs type checks, lint, Vitest on a real SQLite file and Playwright on a real build, all with `TZ=UTC` and no API key, and pushes the image to GHCR only when they pass (TD-17).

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
| cloudflared | Carries the tunnel to the `web` service. Where it runs (a Compose service, as in as-dashboard, or a service of the LXC) is not decided: #14 and #23 list only `web` and `fetch` in Compose (OQ-36) | `cloudflared` (TD-15) | CI1, NFR-07 | System operator (OQ-06) |
| HTTP routes | `GET /`: server-renders the page from the view model. `GET /health`: answers 200 or 503 with a JSON body (§6) | SvelteKit routes on `adapter-node` (TD-01) | FR-13 to FR-24, FR-26, NFR-02, NFR-14 | Unknown (OQ-05) |
| UI components | Map with legend, tooltip, pin and highlight; national cards; forecast cards; trend chart; list of the most dangerous Provinces with the text alternative to the map; advice table (cards on phones); warning bar; footer with 1669. Thai copy only; Risk Level colours only for Risk Level; every badge names its Risk Level | Svelte components, d3-geo, d3-scale, Tailwind v4, daisyUI 5, Kanit, lucide (TD-11 to TD-13) | FR-13 to FR-23, FR-26, NFR-01, NFR-03, NFR-14, NFR-21 to NFR-23 | Unknown (OQ-05) |
| Dashboard read model | `loadDashboard(db, now)` returns the whole page's view model: each Point's Current Forecast for 24 hours after its last successful fetch (FR-12), Daily Max per Point per `date_bkk` that holds every hour from 10:00 to 18:00, Province Heat Index (the value at its Point), National Heat Index (mean of unrounded values, then rounded), Risk Levels, maximum temperatures, forecast days, 5-day trend from the stored hours of past days, dangerous Provinces, the number of Provinces with no data, the Data Time and the warning-bar state (#14). It reads `point_hour`, `point_fetch` and `hourly_fetch_run` only, in one read transaction (#65). It is the main test seam (TD-17) | TypeScript module on the server (language: OQ-28), drizzle queries (TD-03, TD-05) | FR-08 to FR-12, FR-15 to FR-18, FR-21, FR-22, FR-24, FR-27, NFR-02, NFR-08, NFR-15 | Unknown (OQ-05) |
| Read-model cache | Holds the last view model in process memory. On each request it looks up the latest finished row of `hourly_fetch_run`; it recomputes when that run's id or the Asia/Bangkok day changed, or when any one Point has passed its 24 hours since (#9, #65) | In-process memory of the `web` service (TD-05) | FR-27, FR-05 (P3), NFR-02 | Unknown (OQ-05) |
| Heat index module | Pure functions with no I/O: Heat Index in °C from `temp_c` and `humidity` by the full NWS algorithm; half-up rounding to one decimal; Risk Level from the rounded value (#14, #16) | TypeScript module (TD-04) | FR-07, FR-08, FR-10, NFR-17 | Unknown (OQ-05) |
| Reference data | The 77 Points (`prov_code`, `iso`, `prov_th`, `dist_code`, `lat`, `lon`) and 77 Provinces as a JSON or TS file in the repository, built by `scripts/build-points.ts` from `data/thai_mueang_and_bkk_khet_coordinates.csv`; the simplified province TopoJSON. The database refers to a Point by `point_id` = `dist_code` (#9, #14, #16) | Files in the repository (TD-14, TD-11) | FR-01, FR-09, FR-13, NFR-20 | Unknown (OQ-05) |
| Clock | `now: () => Date`, passed to every server function that depends on time, so tests control it (#13, #14) | Function parameter (TD-17) | FR-05, FR-12, FR-22, FR-24, NFR-08, NFR-15 | Unknown (OQ-05) |
| Migrations | Apply the committed drizzle migrations when `web` and when `fetch` start; migrations only add (#9, #14, #15) | drizzle-kit migrations (TD-03) | NFR-19 | Unknown (OQ-05) |
| Fetch job | `runFetch({ db, weatherApi, now, slot, forecastDays })`, one call per attempt: forecast for every Point to request, history of yesterday for Points with fewer than 24 hours, expiry of forecast data older than 24 hours, one `fetch_run` record per attempt, per-Point errors to stdout (#14, #18, #20) | Node entry point `main.ts` of the same image, the old job, run only by hand as `pnpm fetch`. `docker compose run --rm fetch` runs the TMD job, `fetch-tmd.ts` (#64, #67) (TD-01, TD-08, TD-09) | FR-01 to FR-06, NFR-04, NFR-12, NFR-18 | Unknown (OQ-05) |
| WeatherAPI client | HTTP adapter for `forecast.json` and `history.json` under `https://api.weatherapi.com/v1/` (the URL of the recorded samples); at most 10 requests a second; 429 waits as `Retry-After` says; 403 stops the attempt; a response with the wrong shape is a failed Point; the key is read from the environment and never printed (#14, #18) | `fetch` from the Node runtime or another HTTP client (OQ-28) (TD-09) | FR-01 to FR-04, NFR-04, NFR-05, §3.3 | Unknown (OQ-05) |
| SQLite database | One file in a Docker volume holding `forecast_hour`, `history_hour` and `fetch_run` (tables owned by the Backend Schema); WAL mode and a `busy_timeout`, so the `web` reader and the `fetch` writer do not block each other (#9, #14) | SQLite through better-sqlite3 (TD-02) | FR-04 to FR-06, FR-12, NFR-10, NFR-11, NFR-19 | System operator (OQ-06) |
| systemd timers | Start `fetch` every hour on the hour, with Asia/Bangkok written in the unit; the service times out after 58 min 45 s, before the next slot (#23, #67); start the nightly backup (OQ-32) | systemd on the LXC (TD-08, TD-16) | FR-01, FR-03, NFR-08, NFR-10 | System operator (OQ-06) |
| Backup job | Copies the database nightly with `sqlite3 .backup` into a volume inside the LXC, which the vzdump snapshot includes (#1, #14, #23) | `sqlite3` CLI (TD-16) | NFR-10 | System operator (OQ-06) |
| UptimeRobot | Calls `/health` every 5 minutes and emails the operator on failure; the recipient is set in UptimeRobot only (#13) | UptimeRobot Free (TD-18) | FR-24, NFR-06, NFR-09 | System operator (OQ-06) |
| WeatherAPI.com | Upstream weather data, Free plan (#5) | External service (TD-07) | FR-01, FR-03, §3.3 | External |

## 3. Technology stack

No lockfile or package manifest exists yet. Sources give the major version of Tailwind (v4) and daisyUI (5) only. Every other version, the Node runtime, the base image and whether the code is TypeScript are not set by any source; once #15 creates the application, `pnpm-lock.yaml`, `package.json` and the image tags in the Compose file are the source of truth (OQ-28). This section does not give versions from memory.

| Layer | Technology and version | Why chosen | Requirement that depends on it |
|---|---|---|---|
| Frontend and server framework | SvelteKit with `@sveltejs/adapter-node` (#1, #14, #15). Version: OQ-28 | Decided in #1 and #14 (TD-01) | FR-13 to FR-24, NFR-02 |
| Language and runtime | Node (version: OQ-28). #9 and #14 say the reference data is "a JSON or TS file", and #14 names `svelte-check`; neither decides the language (OQ-28) | Required by `adapter-node` (TD-01) | All FRs |
| Package manager | pnpm (#1, #14). Version: OQ-28 | Decided in #1 (TD-01) | NFR-16 |
| Database | SQLite, one file in a Docker volume, WAL, `busy_timeout` (#1, #9, #14). `busy_timeout` value: OQ-35 | One host, small data, same file for web and fetch (TD-02) | FR-04 to FR-06, NFR-10, NFR-19 |
| Database access | `drizzle-orm` with `better-sqlite3`; migrations with `drizzle-kit` (#11, #14, #15). Versions: OQ-28 | Chosen over `node:sqlite` and bare better-sqlite3 in #11 (TD-03) | FR-04, FR-12, NFR-16, NFR-19 |
| Map | `d3-geo`, SVG choropleth from a TopoJSON file (#7, #14). Version: OQ-28 | No tiles, zoom or pan are needed (X5, X6) (TD-11) | FR-13, FR-14, FR-18, NFR-01 |
| Chart | `d3-scale`, hand-written SVG in Svelte, no chart library (#11, #14, #20). Version: OQ-28 | One line chart; the page is all SVG (TD-12) | FR-17, NFR-01 |
| UI styling | Tailwind CSS v4, daisyUI 5 with the project's own theme (#11, #14, #22) | Decided in #11 (TD-13) | SRS §3.1, NFR-21, NFR-23 |
| Font and icons | Kanit for the whole page with tabular figures; lucide line icons (#11, #14). Versions and how the font is served: OQ-28 | Decided in #11 (TD-13) | NFR-01, NFR-14 |
| Infra / Hosting | Docker Compose on a Proxmox LXC; one image, services `web` and `fetch`; systemd timers; Cloudflare Tunnel (#1, #14, #23). Image tags: OQ-28 | Same pattern as as-dashboard (TD-15) | CI1, NFR-07, NFR-08 |
| Container registry | GHCR (#1, #14) | Same pattern as as-dashboard (TD-15) | NFR-16 |
| Auth | None. The page is public and there is no login (X3) | No user classes need it (SRS §2.3) | NFR-07 |
| Monitoring | UptimeRobot Free plan, 5-minute checks, email (#13, #14) | Decided in #13 (TD-18) | FR-24, NFR-09 |
| Tests | Vitest on a temporary SQLite file; Playwright on Chromium, Firefox and WebKit with an iPhone profile; axe-core; Lighthouse by hand (#13, #14, #24). Versions: OQ-28 | Decided in #13 (TD-17) | NFR-01 to NFR-03, NFR-16 to NFR-18, NFR-21, NFR-22 |

> ⚠️ **Join province boundaries by `adm1_srcid`, never by `adm1_pcode`.** HDX changed `adm1_pcode` to a sequence number (`THA.001`), so a join on it puts every Province in the wrong place without an error (#4; `docs/research/thai-province-geojson.md`).

> ⚠️ **Until the Business trial ends (about 2026-12-20), the API key returns more forecast days and more history than the Free plan.** Tests and `pnpm smoke:fetch` run before then do not show Free behaviour. The code must request `days` = 1 + the setting and history for yesterday only, never more (#2, #14, OQ-14).

> ⚠️ **`history.json` with `dt=` today also answers 200 with data** (measured 2026-12-13). Request only yesterday, and accept a day only when all 24 hours are present (#2, #9).

> ⚠️ **Never use a fixed +7 offset.** `date_bkk` is worked out from the Asia/Bangkok zone of the timezone database when a row is written; CI runs with `TZ=UTC` to catch mistakes (#9, #13; NFR-15).

## 4. Technical decisions

TD-01 to TD-18 record decisions the repository owner made in ADR 0001, in issues (closed ones, and the open map #1) or in the spec #14. This document only writes them down. TD-19 and TD-20 are proposals of this document for two points the SRS leaves to TRD §7 (FR-06, FR-24). **Every status is Proposed**, because no tech lead has approved this TRD and no source names one (OQ-05). Where an issue records no alternative, the Options column says so; this document does not invent alternatives. Every date is 2026-12-13, the day all the source issues were closed or written.

| ID | Decision | Options considered | Choice and reason | Requirements affected | Date | Status |
|---|---|---|---|---|---|---|
| TD-01 | Application shape | Not recorded: SvelteKit was agreed before #1 | One SvelteKit application with `adapter-node` and pnpm, one image, two Compose services: `web` (always on) and `fetch` (one-off, `docker compose run --rm fetch`) (#1, #14, #15). Reason: same pattern as as-dashboard; the fetch job reuses the read and write code. Accepted cost: the read-model cache lives in one `web` process; a second process would compute its own copy. | All FRs, NFR-02 | 2026-12-13 | Proposed |
| TD-02 | Database engine | Not recorded | SQLite, one file in a Docker volume, WAL mode with a `busy_timeout` (#1, #9, #14). Reason: one host, small data (hourly values for 77 Points), and the reader and writer are on the same machine. Accepted cost: one writer at a time; the database cannot be shared across hosts. | FR-04 to FR-06, NFR-10, NFR-19 | 2026-12-13 | Proposed |
| TD-03 | Database access and migrations | `node:sqlite`, better-sqlite3, drizzle (#11) | `drizzle-orm` on better-sqlite3; drizzle-kit migrations; both `web` and `fetch` run migrations at start; migrations only add, and a column the previous image still uses is never dropped or renamed within one deploy (#9, #11, #14). Reason: the as-dashboard pattern with SQLite in place of Postgres (#11). Accepted cost: removing a column takes two deploys. | FR-04, FR-12, NFR-16, NFR-19 | 2026-12-13 | Proposed |
| TD-04 | Heat Index source and rounding | The provider's `heatindex_c`; compute it ourselves (#6) | Compute the Heat Index with the full NWS algorithm from hourly `temp_c` and `humidity`; round the Daily Max Heat Index half-up to one decimal before classifying; store `heatindex_c` for checking only (ADR 0001, #6). Reason: the provider's formula is undocumented; TMD, whose values the Department of Health criteria rest on, uses NWS. Accepted cost: the project owns and tests the formula (NFR-17). | FR-04, FR-07, FR-08, FR-10, NFR-17 | 2026-12-13 | Proposed |
| TD-05 | Stored or computed aggregates | Store (materialize) the aggregates; compute when read (#9) | No table holds computed values. The `web` server computes on read and caches in process memory, keyed by the latest finished fetch run and the day, and drops the cache when any one Point passes its 24 hours (#9, #65). Reason: anything computed from a forecast falls under the 24-hour limit (C3). Accepted cost: the first request after each fetch run pays the computation (bounded by NFR-02). | FR-05, FR-27, NFR-02 | 2026-12-13 | Proposed |
| TD-06 | Forecast, history and run records | Questions in #9: how to keep forecast and history of the same day apart; whether history replaces forecast | Since #65 the page reads `point_hour`, where a newer value replaces the stored one of its hour and nothing is deleted, and `point_fetch`, which dates each Point. Before, and in the WeatherAPI job until #68: separate `forecast_hour` and `history_hour`; the current set is the forecast of the latest `scheduled_slot` under 24 hours old, a partial set counts, missing Points stay missing; the fetch job deletes forecast data older than 24 hours at every run; history is append-only with key `(point_id, time_epoch)` and kept without limit, reviewed at 1 GB; one `fetch_run` row per attempt, kept without limit (#9, #14). Reason: the provider's terms (C3) and the rule that missing data is shown as missing (P6). Accepted cost: two missed slots in a row empty the page (NFR-08). | FR-03 to FR-06, FR-12, FR-17, NFR-11 | 2026-12-13 | Proposed |
| TD-07 | Weather provider and plan | Starter plan with 3 forecast days; Free plan with 2; a second source (#5) | WeatherAPI.com Free plan, today plus 2 forecast days, the number of days a setting (#5). Reason: the account is on Free and 2 days meet the need. Accepted cost: one day fewer than the mockup; no fallback source (X8). | FR-01, FR-16, FR-25, NFR-04 | 2026-12-13 | Proposed |
| TD-08 | Fetch schedule and trigger | Once a day at 06:00 (#1); twice a day (#9); every hour (#60) | A systemd timer on the LXC starts `docker compose run --rm fetch` every hour on the hour, with Asia/Bangkok in the unit (#23, #67, replaces #9). The job makes the slot's retries itself and ends by minute 58:35; systemd stops the unit before the next slot (#64, #67). Reason: today's values follow the forecast as it changes during the day (#60). Accepted cost: about 3,720 requests a day (NFR-04), and one Dashboard Image job an hour. | FR-01, FR-03, NFR-08 | 2026-12-13 | Proposed |
| TD-09 | Fetch resilience | Not recorded | Up to 3 retries in the same hour, only for Points that failed, all in the same set (attempts 1 to 4); at most 10 requests a second; on 429 / 2012 wait as `Retry-After` says; on 403 / 2007 stop the attempt and record it as failed; a response with the wrong shape is a failed Point; per-Point errors go to stdout (#1, #9, #14, #18). Reason: recover from short provider failures without spending quota on Points that already succeeded (#9, #14). Accepted cost: about 29% of the monthly WeatherAPI.com quota in the worst case (SRS C6). The scheduled TMD job has its own limits (TD-08, NFR-04; #67). | FR-01, FR-02, FR-06, NFR-04, NFR-12 | 2026-12-13 | Proposed |
| TD-10 | Bangkok Points | Fetch only the 7 provider cells; fetch all 50 khet (#10); fetch Phra Nakhon khet alone (#62) | Fetch one Point, the centre of Phra Nakhon khet (#62, replaces #10). Reason: Bangkok's value is worked out like every other Province's (#60). Accepted cost: a hotter khet is not shown. | FR-01, FR-09, NFR-04 | 2026-12-16 | Proposed |
| TD-11 | Map and boundaries | Sources compared in #4: HDX COD-AB, geoBoundaries, Natural Earth, GADM and others | SVG choropleth with d3-geo, no basemap, tiles, zoom or pan; boundaries from HDX COD-AB `tha_admin1` simplified to 0.5% with the mapshaper command in `docs/research/thai-province-geojson.md`, about 78 KB (28 KB gzip), fields `prov_code`, `iso`, `name_th`, `name_en`, joined by `adm1_srcid` (#4, #7, #14, #16). Reason: CC BY-IGO allows public use with attribution, and the file has all 77 Provinces with Thai names. Accepted cost: an attribution line (C10). Whether the paths are drawn on the server or in the browser: OQ-33. | FR-13, FR-14, FR-18, FR-23, NFR-01, NFR-20 | 2026-12-13 | Proposed |
| TD-12 | Trend chart | A chart library; hand-written SVG (#11) | Hand-written SVG in Svelte with `d3-scale` for the axes (#11, #14, #20). Reason: one line chart, and the page is already SVG. Accepted cost: the project writes axis and accessibility code itself. | FR-17, NFR-01 | 2026-12-13 | Proposed |
| TD-13 | Styling and design system | Reuse the as-dashboard design system; design a new one from the mockup (#11) | New design system from the mockup: Tailwind v4 and daisyUI 5 with the project's own theme, Kanit with tabular figures, navy primary colour, Risk Level colours used only for Risk Level, dark text on the เตือนภัย and เฝ้าระวัง badges, lucide line icons, light mode only; colour values in `DESIGN.md`, a deliverable of #22 (#11, #14, #22). Accepted cost: colour values still open (OQ-12). | SRS §3.1, NFR-21, NFR-23 | 2026-12-13 | Proposed |
| TD-14 | Reference data | Database tables; files in the repository (#9) | Points and Provinces are a JSON or TS file in the repository; no table and no foreign key; the database stores `point_id` = `dist_code`; a test checks 77 Points, 77 Provinces and every `prov_code` against the TopoJSON (#9, #14, #16). Reason: not recorded beyond the decision in #9. Accepted cost: a change to the Points needs a new image. | FR-01, FR-09, NFR-20 | 2026-12-13 | Proposed |
| TD-15 | Hosting, delivery and public access | Not recorded: the as-dashboard pattern was chosen in #1 | Docker Compose on a Proxmox LXC; CI builds the image and pushes it to GHCR; the operator deploys by hand with the runbook; the public reaches the page only through its own Cloudflare Tunnel on a subdomain of the as-dashboard domain (#1, #14, #23). Reason: the same pattern as as-dashboard, and no LXC port is opened (#14). Accepted cost: one host and no automatic deploy. | CI1, NFR-07, NFR-13, NFR-16 | 2026-12-13 | Proposed |
| TD-16 | Backup | Not recorded | Nightly `sqlite3 .backup` into a volume inside the LXC, included in the vzdump snapshot; the runbook covers restore (#1, #14, #23). Reason: the as-dashboard pattern (#1); history cannot be fetched again on the Free plan (C2). Accepted cost: the copy is on the same server as the original; the number kept and the restore test are open (OQ-27). What starts it: OQ-32. | NFR-10 | 2026-12-13 | Proposed |
| TD-17 | Test approach | Not recorded | Test what a module's users can see, at three seams: `loadDashboard(db, now)` on a real seeded SQLite file; `runFetch(...)` against a fake WeatherAPI HTTP server that answers with fixtures recorded from real responses; the page with Playwright on a real build. Plus table tests of the Heat index module and a reference-data test. Drizzle is not mocked; the clock is a parameter; CI runs with `TZ=UTC`; no coverage percentage and no screenshot tests (#13, #14). Reason: a test must fail when behaviour breaks and not when the code is refactored (#14). Accepted cost: no coverage figure to report. | NFR-15 to NFR-18, NFR-20 to NFR-22 | 2026-12-13 | Proposed |
| TD-18 | Health monitoring | Earlier rules in #13 (stale after 08:00 with no data for today), replaced in #9; a limit of 13 hours (#9), for two fetches a day | `/health` answers 503 when no Point may be shown (FR-12), when no slot ever set a Data Time, when the Data Time is older than 3 hours, or when more than 10 Provinces have no data; otherwise 200. `problems` in the JSON body names every cause that holds (#66); UptimeRobot Free checks it every 5 minutes and emails the operator (#9, #13, #14, #15, #18, #60, #65, #66). Reason: the operator hears of failed fetches long before the page empties at 24 hours (#9), and one missed slot raises no alarm. Accepted cost: alerts depend on one outside service (SRS §2.6). | FR-24, NFR-09 | 2026-12-13 | Proposed |
| TD-19 | Closing the `fetch_run` record of an interrupted attempt (FR-06 leaves it to TRD §7) | (a) insert the record at the start with status `failed`, an error saying the attempt did not finish and no end time, and update it at the end; (b) insert it only at the end, so an interrupted attempt leaves no record | **Proposed by this document, no source: (a).** Reason: an attempt killed midway still leaves a trace (NFR-12), and readers that look for runs of status `ok` or `partial` (TD-05) ignore it. Accepted cost: one extra write per attempt. **Conflict:** Craftman's PR #25 (not merged) instead leaves `status` and the end time empty until the attempt ends; the two cannot both stand, and OQ-42 holds the choice. | FR-06, FR-12, FR-27, NFR-12 | 2026-12-13 | Proposed |
| TD-20 | `/health` when the database cannot be read (FR-24 leaves it to TRD §7) | (a) answer 503 with an error in the body; (b) answer 500 from the framework's error handler | **Proposed by this document, no source: (a).** Reason: UptimeRobot alerts on any failure status, and an explicit 503 keeps one meaning for "unhealthy" (CI3). Accepted cost: none found. | FR-24, CI3 | 2026-12-13 | Proposed |

## 5. How each NFR is met

| NFR | Design approach | Component | Proof (per the Measure in the SRS) |
|---|---|---|---|
| NFR-01 page weight | All-SVG page with no chart or map library beyond `d3-geo` and `d3-scale`; TopoJSON simplified to about 28 KB gzip; one font family (TD-11 to TD-13). Where the map is drawn changes how much JavaScript ships (OQ-33) | UI components, Reference data | CI check sums gzip sizes of the built page's JavaScript and of all its resources, failing above 150 KB and 400 KB; the image is not pushed (#24). Tool: OQ-34 |
| NFR-02 server render time | Server rendering from the read model; aggregates cached per fetch run, so only the first request after a run computes (TD-05) | HTTP routes, Dashboard read model, Read-model cache | CI renders `/` against seeded data for all 77 Points and fails above 500 ms; the image is not pushed (#24). Method: OQ-34 |
| NFR-03 LCP | Server-rendered HTML; small page (NFR-01) | HTTP routes, UI components | Lighthouse by hand before each release that changes the UI, emulated Moto G Power on 4G, result in the GitHub Release (NFR-13) |
| NFR-04 provider quota and rate | One slot an hour with at most three attempts; retries only for Points the slot lacks; a rate limiter at 60 requests in any 60 seconds; 429 handling (TD-08; #64) | Fetch job, TMD client | Tests against the fake server count the requests and their rate |
| NFR-05 API key out of repository and CI | Token read from the environment of the `fetch` container only, never logged; `compose.yaml` does not pass it to `web`; CI and tests use the fake server and recorded fixtures; the research samples hold no token (#14, #23, #67) | TMD client, Compose project, CI | Secret scan of the repository finds no token (tool: OQ-34); CI configuration has no TMD secret; CI's image job runs the fetch entry without a token and expects the variable's name (#67); fetch tests run with no network access to TMD |
| NFR-06 alert recipient out of repository | The recipient is set in UptimeRobot; the runbook names the setting, not the address (#13, #23) | UptimeRobot, runbook | Search of the repository finds no recipient address |
| NFR-07 public access only through the tunnel | Design of this document: the `web` port is not published on the LXC's public interface, so only the tunnel reaches it (TD-15). How cloudflared reaches `web` depends on where it runs (OQ-36) | cloudflared, Cloudflare edge | Scan of the host's public address from outside finds no open application port |
| NFR-08 one missed slot does not empty the page | A Point keeps its values until 24 hours after its last successful fetch; with a slot every hour, a missed slot leaves every Point current; the warning bar appears only when no Point is left (#60) | Dashboard read model, Clock | Tests seed fetch runs with controlled times and check the page before and after 24 hours |
| NFR-09 health checked every 5 minutes | UptimeRobot monitor on `/health`, email contact (TD-18) | UptimeRobot, HTTP routes | Monitor settings show 5 minutes and an email contact; a forced 503 produces an email (release checklist, #23) |
| NFR-10 nightly backup | `sqlite3 .backup` into a backup volume; #23 requires the copy to open even when taken while the database is written in the LXC; vzdump includes it (TD-16) | Backup job, systemd timers | Backup file dated last night opens with `sqlite3`, also when taken during a write (#23); the latest vzdump contains it; the runbook describes restore. Number kept: OQ-27 |
| NFR-11 history kept, reviewed at 1 GB | No delete path for `history_hour` or `fetch_run` (TD-06) | SQLite database, Fetch job | Query shows the oldest history day is the first day fetched; the runbook names the 1 GB review point |
| NFR-12 every fetch attempt traceable | One `fetch_run` per attempt, written at start and closed at end (TD-19); per-Point errors on stdout, which systemd sends to the journal | Fetch job, systemd timers | After a test run with forced failures: one record per attempt with the right status, one journal line per failed Point |
| NFR-13 release checks recorded | Runbook checklist: the TMD smoke test (`pnpm smoke:tmd`), Lighthouse, manual accessibility check; results in the GitHub Release (#23) | Runbook | Each GitHub Release for a version that changes the UI or the fetch job has the three results |
| NFR-14 Thai only | All copy is Thai strings in the UI components; the footer wording of #12 verbatim; no outside links (FR-23) | UI components | End-to-end test lists visible text nodes and finds no other language beyond the allowed names |
| NFR-15 Asia/Bangkok days | `date_bkk` computed with the timezone database at write time; day grouping on `date_bkk`; clock injected (TD-06, TD-17) | Fetch job, Dashboard read model | CI with `TZ=UTC`; tests around midnight Asia/Bangkok; code search finds no fixed +7 |
| NFR-16 CI gates | CI runs `pnpm check`, `pnpm lint`, `pnpm test` and `pnpm test:e2e` and pushes to GHCR only when all pass (TD-15, TD-17) | CI | The workflow runs the four commands and pushes only on success |
| NFR-17 Heat Index evidence | Heat index module is pure and table-tested (TD-04, TD-17) | Heat index module, Dashboard read model | Six test groups pass in CI: SR 90-23 reference values per branch within ±0.01 °C with a source per row; the NWS table within ±0.6 °F; Phrae 35.8 °C at 79% → 59.5 °C; Risk Level boundaries and half-up rounding (32.95 → 33.0, 41.94 → 41.9, 41.95 → 42.0); Bangkok from Phra Nakhon khet alone; National as mean of 77 |
| NFR-18 fetch tests without the real API | The WeatherAPI client is passed to `runFetch` as `weatherApi` (#14), so tests give it the fake server's address; fixtures from `docs/research/weatherapi-samples/`; Playwright global setup runs the real fetch entry point against the fake server into a temporary database (#13, #14) | Fetch job, WeatherAPI client | Tests for success, 3 retries, partial success, malformed responses, 429 and 403, incomplete history and expiry pass with no network access to WeatherAPI |
| NFR-19 additive migrations | Both services migrate at start; additive only; WAL and `busy_timeout` (TD-02, TD-03) | Migrations, SQLite database | Review of each migration; a test starts the old and the new image against one database (how in CI: OQ-34) |
| NFR-20 reference data checked | Reference data and TopoJSON in the repository (TD-11, TD-14) | Reference data | Test: 77 Points, 77 Provinces, one Point each, every `prov_code` matches an `adm1_srcid`, and the TopoJSON has 77 features (#16) |
| NFR-21 WCAG 2.2 AA | Semantic HTML, text badges, dark text on light badges, the map's information in the Province list or a text alternative, keyboard use for the list and the map (FR-26; OQ-22) | UI components | axe-core in Playwright on a large screen and at 360 px, with data and with the warning bar, no AA violation (#24); manual keyboard and VoiceOver or TalkBack check before release |
| NFR-22 phones and browsers | Grid layout for large screens, single column up to 760 px (#7, #14, #22) | UI components | Playwright on Chromium, Firefox and WebKit (iPhone profile) including 360 px: no horizontal scrolling, every section present |
| NFR-23 Risk Level never colour alone | Every badge renders the Risk Level name; badge colours from `DESIGN.md` checked for AA (TD-13) | UI components | End-to-end test reads each badge's text; axe-core contrast check passes |

## 6. API design

- **Style:** no public data API. The system serves one server-rendered HTML page and one JSON health endpoint, both without versioning. The page gets its data from the read model on the server, not from a JSON call (TD-01, TD-05).
- **Spec:** no OpenAPI file; the `/health` contract is #14 and FR-24. Error format: `/health` uses HTTP status as the signal (CI3). Pagination: not applicable.

| Method | Endpoint | Description | Auth / Role | Request | Response | FR |
|---|---|---|---|---|---|---|
| GET | `/` | The dashboard page, server-rendered from `loadDashboard(db, now)`: map, cards, forecast, trend, list, advice, warning bar, footer | None: General public, Public health staff (SRS §2.3) | None | HTML. With no unexpired Point the page shows the warning bar and every Province as "ไม่มีข้อมูล" (FR-22, #15) | FR-13 to FR-23, FR-26 |
| GET | `/health` | Data health for the uptime monitor | None: UptimeRobot (system actor, SRS §2.3) | None | 503 when no Point may be shown (`no-forecast`), no slot ever set a Data Time (`no-data-time`), the Data Time is older than 3 hours (`stale`), or more than 10 Provinces have no data (`missing-provinces`); 503 when the database cannot be read (TD-20). Otherwise 200. The JSON body is `{status, problems, dataTime, missingProvinces}`, and `problems` lists every cause that holds in that order (#14, #18, #65, #66) | FR-24 |

## 7. Integration implementation

The contract for each interface is in SRS §3.3. This section covers implementation only.

| Interface (SRS §3.3) | Mechanism | Authentication | Retry / error handling | Frequency | Contact |
|---|---|---|---|---|---|
| WeatherAPI.com Forecast API | HTTPS `GET` from the WeatherAPI client in the `fetch` container, one call per Point, `days` = 1 + the forecast-days setting; the rate limiter keeps at most 10 calls a second | Account key from the container environment, never logged (NFR-05) | Failed Points retried up to 3 times in the same hour (TD-09; what starts the retries: OQ-29); 429 / 2012 waits for `Retry-After`; 403 / 2007 ends the attempt as failed; wrong shape or network error marks the Point failed and prints the error; per-request timeout: OQ-35 | Only when `pnpm fetch` is run by hand (#67) | None recorded |
| WeatherAPI.com History API | HTTPS `GET` from the same client, `dt` = yesterday (Asia/Bangkok), only for Points whose yesterday has fewer than 24 hours stored | Same key | A response with fewer than 24 hours is discarded and the next slot tries again; a day still incomplete at the end of the next day is lost on the Free plan (C2); same 429 / 403 handling | Only when `pnpm fetch` is run by hand (#67) | None recorded |
| UptimeRobot (Free plan) | Inbound HTTPS `GET /health` through Cloudflare; the `web` service answers from the read model | None; the endpoint is public and holds no secret | The monitor retries and emails as configured in UptimeRobot; nothing in the application | Every 5 minutes | System operator (OQ-06) |
| OCHA HDX COD-AB Thailand `tha_admin1` | Downloaded once by hand, simplified with the mapshaper command in `docs/research/thai-province-geojson.md`, and the TopoJSON committed to the repository (#4, #16) | None | Not applicable at run time; the reference-data test catches a bad file (NFR-20) | Once; again only if the boundaries change | None recorded |
| Point reference file | 77 of the 126 rows of `data/thai_mueang_and_bkk_khet_coordinates.csv`, written to `src/lib/reference/points.json` by `scripts/build-points.ts` (#9, #16, #62) | None | The reference-data test (NFR-20) | Once; again when Points change | Repository owner |

**Error cases the SRS leaves to this section:**

- **FR-06, the job stops before the attempt ends:** TD-19 (record written at start as failed with no end time, updated at the end).
- **FR-24, the server cannot read the database:** TD-20 (answer 503).

## 8. Security design

| Topic | Design | NFR |
|---|---|---|
| Authentication | None in the application: the page and `/health` are public and there is no login (X3). The operator works on the host by shell, outside the application (SRS §2.3) | NFR-07 |
| Authorization | None: no user writes anything through the application. The only inputs are the scheduled fetch and the operator's configuration | NFR-07 |
| Secret management | The TMD token (`TMD_NWP_TOKEN`) lives only in the environment of the `fetch` container on the host, not of `web`, and in the developer's own environment; it is never written to the repository, CI, research samples or logs (#14, #23, #67). Only `pnpm fetch:tmd` and `pnpm smoke:tmd` read it, and it travels only in the Authorization header (#61, #64). No service of `compose.yaml` gets the WeatherAPI key any more (#67). CI holds no token. The alert recipient lives only in UptimeRobot. How the environment file is placed on the host: the runbook (#23) | NFR-05, NFR-06 |
| Encryption | In transit: HTTPS between visitors and Cloudflare, the Cloudflare Tunnel to the LXC, HTTPS to the TMD API, which only the fetch job and `pnpm smoke:tmd` call (#61, #64, #67). At rest: none; the database holds only public weather data and no personal data (FR-04; SRS §5.3) | NFR-07 |
| Exposure | Design of this document: the `web` port is not published on the LXC's public address; the tunnel is the only way in (TD-15; OQ-36) | NFR-07 |

Column-level personal data protection and row-level access are in Backend Schema §7; the system stores no personal data. Whether the page may use analytics or cookies is open (OQ-23).

## 9. Environments and deployment

| Environment | Purpose | Host | Data used |
|---|---|---|---|
| Developer machine | Development; `docker compose config` and a `fetch` run against the fake TMD (#23, #67); `pnpm smoke:tmd` against the real API with the developer's token (#61) | The developer's computer | Recorded fixtures; one real Point for the smoke test, which writes no database |
| CI | The four gates and the budget checks before an image is pushed (#13, #24) | GitHub Actions runner, as in as-dashboard (OQ-34) | Recorded fixtures and seeded data; no key, no network call to WeatherAPI |
| Staging | Not applicable: no source has a staging environment | None | None |
| Production | Live public page | LXC on the operator's Proxmox server; host name, domain and subdomain come from the operator (#1) | Real TMD data (#65) |

- **Deployment diagram:**

![Deployment diagram](diagrams/deployment.png)

*Source: [`diagrams/deployment.drawio`](diagrams/deployment.drawio).*

- **Backup and restore:** nightly `sqlite3 .backup` into a backup volume inside the LXC; vzdump snapshots include it; the runbook describes restoring a backup, and the switch to TMD and back with a backup kept outside the nightly rotation (TD-16, #23, #67). What starts the backup and when: OQ-32. How many are kept and how a restore is tested: OQ-27.

## 10. CI/CD

- **Pipeline:** CI runs with `TZ=UTC` (on every push and pull request, as in as-dashboard): `pnpm check` (svelte-check), `pnpm lint` (prettier and eslint), `pnpm test` (Vitest on a temporary SQLite file), `pnpm test:e2e` (Playwright on a real build, Chromium, Firefox and WebKit with an iPhone profile, axe-core), the JavaScript and page-weight budgets and the server-render check (#13, #14, #15, #24). The image is built and pushed to GHCR only when every step passes. As in as-dashboard, CI never deploys and holds no credential for the server (#1, #14; details confirmed in #15).
- **Branching:** `main` is the base branch. No source sets a branching or tagging rule, which commits publish an image, or how images are tagged (OQ-38).
- **Deploy:** by hand by the operator, following the runbook: pull the image from GHCR and run it with Docker Compose (#1, #14, #23). Both services migrate at start, and migrations only add, so an old `fetch` run and a new `web` can share the database during a deploy (TD-03). Rollback steps: OQ-38.
- **Before a production deploy:** for a version that changes the UI or the fetch job, the runbook checklist (the TMD smoke test, Lighthouse, manual accessibility check) is done and recorded in that version's GitHub Release (NFR-13).

## 11. Monitoring and logging

| Metric / Log | Tool | Alert condition | Retention | NFR |
|---|---|---|---|---|
| `/health` status | UptimeRobot Free | 503 or no answer: email to the operator | As UptimeRobot keeps it | NFR-09 |
| Fetch attempts (slot, attempt, start, end, status, Point counts, error) | `fetch_run` table, and `hourly_fetch_run` for the TMD job | None automatic; `/health` reflects the Data Time, from `hourly_fetch_run`, and the Provinces without data | Without limit (#9) | NFR-12, NFR-11 |
| Per-Point fetch errors | stdout of the `fetch` container, collected by the systemd journal | None automatic | Journal retention: OQ-35 | NFR-12 |
| Database file size | Checked by hand as the runbook says (#9) | Review the history retention above 1 GB | Not applicable | NFR-11 |
| Provider calls per day | Fetch log (NFR-04's Measure) | None | Without limit | NFR-04 (OQ-39) |
| Nightly backup | Backup file in the backup volume | None automatic; checked at release (#23) | OQ-27 | NFR-10 |

## 12. Testing strategy

NFR-16 sets no coverage percentage and leaves to the TRD the behaviours that must have tests. They are: the Heat Index formula, Risk Level classification and rounding, Province and National aggregation (Bangkok, missing Provinces), the values that may be shown and partial runs, the expiry of each Point, the warning bar, Provinces with no data, the trend from history only, fetch retries and errors, history fill, and the `/health` cases (#13, #14, #16 to #21).

| Level | Covers | Tool | Pass criteria |
|---|---|---|---|
| Unit (table tests) | Heat index module: SR 90-23 reference values per branch, the NWS table, the Phrae example, Risk Level boundaries and half-up rounding (FR-07, FR-08, FR-10). Reference data: counts and the TopoJSON join (NFR-20) | Vitest | All rows pass within ±0.01 °C (reference values) and ±0.6 °F (NWS table); every fixture row names its source (NFR-17) |
| Integration: read model | `loadDashboard(db, now)` on a real temporary SQLite file seeded by the test: Province Heat Index (Bangkok from Phra Nakhon khet alone), National Heat Index as the mean before rounding (with a case where the order matters), Provinces with no data left out of the mean (#19), Risk Levels, each Point at 24 hours after its last fetch and just after, a partial run that keeps older values, the Data Time at 66 and 67 Points, warning bar, cache dropped on a new run or when any Point expires, the same page with WeatherAPI rows present, forecast days per the setting, trend from the hours kept of past days with missing days, dangerous-Provinces list including an empty level, `date_bkk` under `TZ=UTC` (FR-08 to FR-12, FR-15 to FR-18, FR-22, FR-27) | Vitest, drizzle on better-sqlite3, not mocked | All pass in CI with `TZ=UTC` |
| Integration: fetch job | `runFetch(...)` against a fake WeatherAPI HTTP server answering with recorded fixtures, into a real SQLite file: success, success after retries, still failing after 3 retries, partial success, malformed response, 429, 403, history only for incomplete Points, incomplete history discarded, re-run makes no duplicate rows, expired forecast deleted, call count and rate (FR-01 to FR-06, NFR-04, NFR-18) | Vitest, fake HTTP server | All pass with no network access to WeatherAPI |
| Integration: `/health` | 503 with no unexpired Point, with no Data Time, with a Data Time older than 3 hours, with more than 10 Provinces missing, when the database cannot be read (TD-20); 200 with the JSON body otherwise (FR-24) | Vitest or Playwright | Every case has a test (#18) |
| E2E | The page on a real build; global setup runs the real fetch entry point against the fake server into a temporary database, with `fetched_at` seeded: each Province path's colour against its Risk Level, tooltip, pin and unpin, highlight from the list, keyboard-only use, every Province's Risk Level in the accessibility tree, cards and forecast values, data time, trend points including a missing day, warning bar with every Province grey, section order at 360 px and on a large screen, no horizontal scroll at 360 px, footer lines and no links, advice table and phone cards, one and two missed slots (FR-13 to FR-23, FR-26, NFR-08, NFR-14, NFR-22, NFR-23). Screens and flows: App Flow | Playwright on Chromium, Firefox and WebKit (iPhone profile); DOM checks, no screenshots | All pass in CI |
| Accessibility | WCAG 2.2 AA on a large screen and at 360 px, with data and with the warning bar (NFR-21) | axe-core in Playwright; manual keyboard and VoiceOver or TalkBack before release | No AA violation; manual check recorded in the GitHub Release |
| Performance | Page weight and server render time in CI (NFR-01, NFR-02); LCP by hand before release (NFR-03) | CI checks (tools: OQ-34); Lighthouse | ≤ 150 KB JS gzip, ≤ 400 KB page gzip, ≤ 500 ms render with 77 Points; LCP ≤ 2.5 s on emulated Moto G Power over 4G |
| Load | Not applicable: no capacity requirement exists (OQ-24) | None | None |
| Security | No key in the repository or CI (NFR-05); no recipient address in the repository (NFR-06); no open port from outside (NFR-07) | Secret scan (tool: OQ-34); external port scan by hand | Per the Measures of NFR-05 to NFR-07 |
| Operations | `docker compose config` passes; `docker compose run --rm fetch` against the fake server writes data `web` can read; the timer units name Asia/Bangkok; the backup opens with `sqlite3` while `web` writes (#23); old and new image on one database (NFR-19) | Developer machine, by hand (#23) | All pass before the first deploy |
| TMD smoke | `pnpm smoke:tmd` calls the real TMD API for one Point (#61) | By hand before each release (#67) | It prints the available range, sample values and Heat Index, and ends with `smoke: ok`; result in the GitHub Release |

## 13. Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 0.4 | 2026-12-17 | Craftman for the repository owner | `/health` fails after 3 hours and names each cause (#66): TD-18, the `/health` route in §6 and its test in §12. |
| 0.3 | 2026-12-17 | Craftman for the repository owner | The page and `/health` read the TMD tables only (#65): read model, cache, TD-05, TD-06, TD-18 and the `/health` route. |
| 0.2 | 2026-12-14 | Document-writer (AI agent) for the repository owner | Replaced the provisional open-question IDs with OQ-28 to OQ-39 of SRS §6.4 and removed the provisional list. Corrected the claim that every decision comes from a closed issue: the map #1 and the spec #14 with its tickets are open. Noted on TD-19 that PR #25 disagrees (OQ-42). |
| 0.1 | 2026-12-13 | Document-writer (AI agent) for the repository owner | First draft from SRS v0.2, ADR 0001 and issues #1 to #24. TD-01 to TD-20 (all Proposed); diagrams architecture, class, sequence-fetch, sequence-read and deployment; provisional open questions (now OQ-28 to OQ-39). |
