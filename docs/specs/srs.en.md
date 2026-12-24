# Software Requirements Specification: Heat Health Dashboard

**Product:** Heat Health Dashboard (`heat-health-dashboard`): a public Thai-language web page that shows the heat-related health Risk Level of every Province in Thailand each day, using the Department of Health (กรมอนามัย) criteria, for the general public.

| | |
|---|---|
| **SRS version** | 0.8 |
| **Date** | 2026-12-23 |
| **Status** | Draft. This SRS adds no requirement that the PRD, the glossary, ADR 0001 or a GitHub issue of the repository does not support. |
| **Derived from** | [PRD](prd.en.md) v0.6 (Draft; the repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft); [`GLOSSARY.md`](../../GLOSSARY.md) and [ADR 0001](../adr/0001-compute-heat-index-with-nws.md) on `main` at 61116f8; issues [#1](https://github.com/rawinan-soma/heat-health-dashboard/issues/1) to [#13](https://github.com/rawinan-soma/heat-health-dashboard/issues/13) with all comments; the first-version spec [#14](https://github.com/rawinan-soma/heat-health-dashboard/issues/14) and its tickets #15 to #24 (created 2026-12-13); the change to TMD, [#60](https://github.com/rawinan-soma/heat-health-dashboard/issues/60) to [#68](https://github.com/rawinan-soma/heat-health-dashboard/issues/68); the Partial Day, [#82](https://github.com/rawinan-soma/heat-health-dashboard/issues/82); the day after tomorrow from WeatherAPI, [#87](https://github.com/rawinan-soma/heat-health-dashboard/issues/87); ADRs [0002](../adr/0002-one-attempt-per-slot-by-lease.md) to [0008](../adr/0008-day-after-tomorrow-from-weatherapi.md); the Point file `data/thai_mueang_and_bkk_khet_coordinates.csv` on `main` at 471251c; the research notes in [`docs/research/`](../research/) |
| **Feeds** | [TRD](trd.en.md) v0.8, [Backend Schema](backend-schema.en.md) v0.6, [App Flow](app-flow.en.md) v0.7 (all Draft) |
| **Authority** | The issues hold the decisions; a later comment overrides an earlier one where it says so (for example #9 overrides the staleness rule of #13). #14 is the owner's synthesis of #1 to #13 for the first version, and its tickets #15 to #24 add details (for example #19 decides how Provinces with no data enter the National Heat Index). [`GLOSSARY.md`](../../GLOSSARY.md) is the canonical glossary and ADR 0001 is the recorded architecture decision. **Where this SRS and either of them disagree, they win and the disagreement is a bug in this document: report it.** Where two sources disagree with each other, this SRS opens an OQ and does not pick one. |

> **This document invents nothing.** Every requirement below traces to a PRD user story (US-nn), a PRD scope item (S-n), a GitHub issue (#n), the glossary or ADR 0001, and the trace is printed on the requirement. Where something is genuinely undecided, it is listed in §6.4 Open questions rather than guessed at.

> **What this SRS owns, and what it points to.** It owns FR, NFR, user classes, external interface requirements, constraints, assumptions, accepted risks, the open-question register for the whole document set, the glossary and traceability. It does not restate scope (PRD), architecture and stack (TRD), the data model (Backend Schema) or screens, routes and state transitions (App Flow).

## 1. Introduction

### 1.1 Purpose of the software

PRD §2 item 1 states the problem, taken from the spec #14: during hot weather, the public and public health staff have no single place to see each Province's heat-health Risk Level by the Department of Health criteria; the common "feels like" numbers use a different formula, so they do not match the advice; and no source lists the dangerous Provinces with the advice on one page (#14, Problem Statement). Evidence, impact, why now and success metrics are still missing (OQ-01, OQ-02). What they do record is a measurement problem: the first weather provider's own heat index used an undocumented formula and could not be matched to the Department of Health criteria, which rest on the NOAA/NWS Heat Index used by the Thai Meteorological Department (กรมอุตุนิยมวิทยา) (PRD §2 item 2; #3, #6). They also record a source problem: the original mockup names the Thai Meteorological Department as the source of the mockup's numbers, so readers could think it vouches for them (PRD §2 item 3; #12).

**The purpose of this software is to show the general public, each day, the Risk Level of every Province of Thailand by the Department of Health criteria, computed from the forecasts of the Thai Meteorological Department (TMD), and for the day after tomorrow of WeatherAPI.com, with the same Heat Index method TMD uses**, in which:

- **every Risk Level comes from a Heat Index this system computes itself with the NWS algorithm**, never from a provider's value (ADR 0001);
- **a Point's forecast is never shown longer than 24 hours after its last successful fetch**, and the trend uses History only: the hours kept of past days (#9, #60, #65);
- **a Province with no data is never shown as safe**: it is grey and labelled "ไม่มีข้อมูล", apart from "ปกติ" (#1, #9).

The software does not measure or show observed weather, does not replace official warnings, and has no login and no staff tools (PRD §3 non-goals, X3). Its Dashboard Image, added after the first version, has its requirements in #48 and ADR 0005, not here (X1). It does not change the Department of Health criteria or advice (S4).

### 1.2 Document conventions

**Vocabulary.** Capitalised domain terms (Point, Province, Heat Index, Daily Max Heat Index, Province Heat Index, National Heat Index, Risk Level) mean exactly what [`GLOSSARY.md`](../../GLOSSARY.md) says they mean, including the words it rules out. They are not redefined here; §6.1 is an index back to it.

**Thai domain terms are kept where the repository keeps them**: the Risk Level names เฝ้าระวัง, เตือนภัย, อันตราย, อันตรายมาก; the labels "ปกติ" (below every Risk Level) and "ไม่มีข้อมูล" (no data); the footer wording of #12; the names of government bodies.

**Requirement identifiers.**

| Prefix | Meaning | Stability |
|---|---|---|
| `FR-nn` | Functional requirement (§4) | Stable. Referenced by diagrams, TRD, Schema, App Flow and the traceability matrix. |
| `NFR-nn` | Non-functional requirement (§5) | Stable. |
| `OQ-nn` | Open question (§6.4), **not** a requirement. Raised from any document in the set. | Closes when decided. |
| `US-nn`, `S-n`, `X-n` | PRD user story, in-scope item, out-of-scope item | Owned by the PRD; cited here, never redefined. |
| `TD-nn` | TRD technical decision | Owned by the TRD; cited in §6.2. |
| `P-n`, `C-n`, `A-n`, `R-n`, `CI-n`, `Ref-n` | Premise, constraint, assumption, accepted risk (§6.3), communication interface, reference (§1.5) | Owned by this SRS. |

**Modal verbs.** *Must* / *shall* = mandatory. *Must not* = prohibited. *May* = genuinely optional. **There are no "should"s in §4 and §5**: each was decided, so a soft verb would misrepresent it.

**Source citations.** Every requirement carries a **Source** line naming the PRD item and the issue, glossary entry or ADR it comes from. `#n` means issue n of `rawinan-soma/heat-health-dashboard`. "ADR 0001" means [`docs/adr/0001-compute-heat-index-with-nws.md`](../adr/0001-compute-heat-index-with-nws.md). There is no separate authoritative spec.

**⚠️ *Do not "fix" this*.** The marker flags a decision that reads like a bug and is not, for example a Province with missing data that is not filled from an earlier run. Each one cites the issue that decided it. A change to any of them reopens that issue's decision.

**Numbers.** Every threshold, time limit and count comes from an issue, the glossary, ADR 0001 or a research note, and cites it. Figures that were measured say so and give the date; most come from live API calls during research.

**Times and dates.** Days are calendar days in Asia/Bangkok (glossary, Daily Max Heat Index). Instants are stored as epoch integers together with the Asia/Bangkok date, worked out from the timezone database at write time, never from a fixed +7 offset (#9). The page shows dates and times in the Buddhist era, such as "13 ธ.ค. 2569 06:00 น." (OQ-18).

### 1.3 Scope

**Scope is owned by the PRD (§6: S1 to S14 in scope, X1 to X14 out of scope) and is not restated here.** Every FR below cites at least one S-n or US-nn; an FR that cannot is out of scope until the PRD changes.

**Data scope at requirement level.** The system holds, per Point and per hour, only air temperature (`temp_c`) and relative humidity (`humidity`), from the TMD forecast (#60). For the day after tomorrow it also holds, per Point, the highest Heat Index and temperature worked out from WeatherAPI's hours (#87). There are 77 Points, one per Province: the town of 76 Provinces and the centre of Phra Nakhon khet for Bangkok (glossary; #62).

> ⚠️ **Bangkok has one Point, like every other Province.** Its value is that of Phra Nakhon khet, so another khet may be hotter (#62, replaces #10). The page shows no note about the Point (#60). A per-khet view is out of scope (X2).

### 1.4 Intended audience and reading order

| Reader | Read |
|---|---|
| **Repository owner and producer** | §1, §2.1, §2.3, §6.3, §6.4 |
| **Developer** | §1.2, §2, §4, §5, §3, §6.2 |
| **Tester** | §4 and §5 (each Post-condition and Measure is a test), §6.2 |
| **System operator** | §2.4, §2.5, §3.3, §3.4, §5.2, §5.4, §6.5 |
| **Writers of the TRD, Backend Schema and App Flow** | §2.3, §3, §4, §5, §6.4 |

### 1.5 References

| Ref | Document |
|---|---|
| Ref-1 | [PRD](prd.en.md) **v0.6, 2026-12-23** (Draft): scope, user stories, goals |
| Ref-2 | [`GLOSSARY.md`](../../GLOSSARY.md) on `main` at 61116f8: canonical domain terms |
| Ref-3 | [ADR 0001: Compute the Heat Index ourselves with the NWS algorithm](../adr/0001-compute-heat-index-with-nws.md) |
| Ref-4 | Issues #1 (map and planning decisions), #2 to #13 of `rawinan-soma/heat-health-dashboard`, with all comments; #14 (spec: first version) and its tickets #15 to #24 |
| Ref-5 | [`docs/research/tmd-samples/README.md`](../research/tmd-samples/README.md): real answers of the TMD forecast API and what they show (#60, #61) |
| Ref-6 | [`docs/research/doh-heat-index-formula.md`](../research/doh-heat-index-formula.md): the NWS algorithm and the Department of Health sources (#3) |
| Ref-7 | [`docs/research/thai-province-geojson.md`](../research/thai-province-geojson.md): province boundary source (#4) |
| Ref-8 | [`docs/research/bkk-grid-dedup.md`](../research/bkk-grid-dedup.md): the 50 Bangkok khet on the first provider's weather grid (#10) |
| Ref-9 | [`prototypes/dashboard-layout/index.html`](../../prototypes/dashboard-layout/index.html): three layout variants (#7). Input, not a decision, except where #7 decides. |

## 2. Overall Description

### 2.1 Product perspective

**A new, standalone product.** It replaces no existing system. It reads hourly weather forecasts from the TMD forecast API, and those of the day after tomorrow from WeatherAPI, computes Heat Index values and Risk Levels itself, and publishes one public page. A separate uptime service checks its health endpoint and emails the system operator.

![Context diagram](diagrams/context.png)

*Source: [`diagrams/context.drawio`](diagrams/context.drawio).*

Four properties of that position are load-bearing:

- **One weather source for each day, no fallback.** The day after tomorrow comes from WeatherAPI only, because TMD's forecast for it usually ends before the afternoon (#87; ADR 0008). All other weather data on the page comes from the TMD forecast API (S8; #60, #65). Neither source fills in for the other. A Point whose fetches fail keeps its last values for 24 hours; when every Point has expired, the page has no current values and says so (#9, #65).
- **The shape of TMD's forecast shapes the data model.** A forecast may start part-way through the day, and TMD gives no past days. So the system merges each new forecast into the values it holds, hour by hour, and keeps the last value of every past hour as History (#60, #64; ADR 0006).
- **The public reads, nobody writes.** There is no login and no staff tool (X3). The only inputs are the scheduled fetch and the operator's configuration.
- **The criteria are borrowed, not owned.** The Department of Health thresholds and advice are used as the mockup shows them, without change (S4; #1).

**The seven premises the whole design rests on.** An implementer who quietly reverses one of them breaks something that is not local to the code they are editing.

| # | Premise |
|---|---|
| P1 | **The Heat Index is computed by this system with the full NWS algorithm** from hourly `temp_c` and `humidity`. TMD sends no heat index, and none from any provider is stored or shown (ADR 0001; #6, #60). |
| P2 | **A Risk Level is the category of a Province Heat Index rounded half-up to one decimal place**, and the rounded number is the one shown (glossary; ADR 0001; #6). |
| P3 | **Every value shown for today and the forecast days expires 24 hours after its Point's last successful fetch from its own source**: raw hours, computed Heat Index and every aggregate (#9, #60, #65, #87). |
| P4 | **The trend uses History only**: the last TMD forecast kept for each hour of a past day. A day with no stored hours has no point (#60, #65). |
| P5 | **Bangkok is one Province with one Point: the centre of Phra Nakhon khet** (glossary; #62; X2). |
| P6 | **Missing data is shown as missing.** A Point that failed keeps its last values for 24 hours, and is then "ไม่มีข้อมูล" (#60, #65, replaces #9). |
| P7 | **Points and Provinces are reference data in the code, not database rows.** The database stores a Point's `dist_code` as its identifier (#9). |

### 2.2 Product functions

| Function | Requirements |
|---|---|
| **Fetch weather data**: forecast every hour on the hour, Asia/Bangkok, retry failed Points, store the hours, keep past days as History, record each attempt | FR-01, FR-02, FR-03, FR-04, FR-06 |
| **Never show an old forecast as current**: date each Point's forecast so that it expires after 24 hours | FR-05 |
| **Compute Heat Index values and Risk Levels**: hourly NWS Heat Index, Daily Max, Province, National and Region Heat Index, Risk Level, the values that may be shown, cache | FR-07, FR-08, FR-09, FR-10, FR-11, FR-12, FR-27, FR-28 |
| **Show today's risk**: map with its zoom to a Region, Province details, national cards, Province Ranking, chart of the Regions, chart of the Provinces at each level | FR-13, FR-14, FR-15, FR-18, FR-26, FR-28, FR-29 |
| **Show the days around today**: forecast cards, 5-day trend | FR-16, FR-17 |
| **Tell people what to do**: Department of Health advice, emergency number 1669 | FR-19, FR-20 |
| **Be honest about the data**: last update time, warning when no current forecast is left, footer with sources and disclaimer | FR-21, FR-22, FR-23 |
| **Let the operator run it**: health endpoint, number of forecast days as a setting | FR-24, FR-25 |

**Functions the product deliberately does not have**, restated because their absence is a decision: no per-khet Bangkok view (X2); no login or staff tools (X3); no "check your province" section (X4); no day selector on the map (X5, FR-13); no free zoom, pan, basemap or tiles (X6); no third forecast day after today (X7, FR-25); no fallback source and no values merged from two sources (X8); no display or classification by a provider's heat index (X9, FR-07); no calculation explainer, no "ค่าคาดการณ์" labels, no outside links (X10, FR-23); no "แหล่งข้อมูลอุตุนิยมวิทยา: กรมอุตุนิยมวิทยา" line (X11, FR-23); no dark mode (X12); no call link or fixed 1669 button (X13, FR-20); no trend filled from old forecasts (X14, FR-17).

### 2.3 User classes and characteristics

| Class | Count | Authenticated | Characteristics | Frequency |
|---|---|---|---|---|
| **General public** | Unknown (OQ-24) | No. Anyone with the address can open the page (S1; X3) | Reads Thai. Uses a computer or a phone, possibly a screen reader or only a keyboard (#13). Sees today's Risk Levels, the national values, the forecast, the trend, the advice, 1669 and the footer. Never sees the fetch log or the health detail beyond what the page shows. People in at-risk groups and outdoor workers are part of this class; the advice table has a column for them (OQ-07). | Unknown (OQ-24) |
| **Public health staff** (เจ้าหน้าที่สาธารณสุข) | Unknown (OQ-24) | No. They use the same public page; there are no staff tools (X3) | Need to explain where a Risk Level comes from: Bangkok from Phra Nakhon khet (#62), the NWS method, Daily Max, the National mean, the trend from history (#14, stories 27–31; PRD §4, US-20). | Unknown (OQ-24) |
| **System operator** | Unknown (OQ-06) | Not through the application. Works on the host by shell and receives alert emails from the uptime service (#1, #13) | Deploys by hand and follows the runbook (#1). Sets the number of forecast days (#5). Reads the fetch log and the journal. Runs the release checklist (#13). | When alerted, and at each release (#13) |

The page tells the public what the data is in the footer: who made it, where the criteria, the weather data and the boundaries come from, and that the values are forecasts that must not be the only basis for safety decisions (#12). Needs and motivations are in PRD §4.

The uptime service (UptimeRobot) and the scheduler that starts the fetch job are system actors, not user classes. They appear in §2.8.1 and §3.3.

### 2.4 Operating environment

| Layer | Environment |
|---|---|
| **Client** | Screens 360 px wide and wider; Chrome on Android; Safari on iOS 16 and later; the latest two versions of Chrome, Edge and Firefox on desktop (#13). Light mode only (X12). |
| **Edge** | Cloudflare Tunnel, on a subdomain of the same domain as as-dashboard, with its own tunnel (#1). |
| **Host** | Docker Compose on a Proxmox LXC; the fetch job is a one-off container started by a systemd timer (#1). |
| **Upstream** | TMD forecast API, hourly forecast by place (#60, #61). It is the weather source of every day but one. WeatherAPI's hourly forecast is the source of the day after tomorrow (#87). |
| **Mail** | The system sends no mail. UptimeRobot emails the operator; the recipient address is set in UptimeRobot and is not in the repository (#13). |
| **Timezone** | Asia/Bangkok for every calendar day; CI runs with `TZ=UTC` to catch offset bugs (#9, #13). |

**Implementation stack is owned by the TRD (§3).** The stack decisions recorded in #1 and #11 (SvelteKit with `adapter-node`, pnpm, SQLite with drizzle and better-sqlite3, Tailwind v4 and daisyUI 5, d3-geo and d3-scale, Kanit, lucide) are cited there as TD-nn, not listed here as requirements.

### 2.5 Design and implementation constraints

**Imposed by the TMD forecast API, absorbed, not chosen:**

| # | Constraint | Consequence |
|---|---|---|
| C1 | **TMD serves a range of dates that moves.** The range covered about three days from the start of the current forecast, and that start may be part-way through today. A date or hour outside it is answered with HTTP 422 (#60, #61; Ref-5) | The job asks TMD for the range at the start of every attempt and requests only days inside it. The page shows at most 2 days after today (S6; X7; FR-25). |
| C2 | **TMD serves no past days** (#60; Ref-5) | An hour that no fetch stored before it passed stays missing for good. A day that lacks an hour from 10:00 to 18:00 has no value once it is past, and the trend may have a gap for it (FR-03, FR-08, FR-17). |
| C3 | **One request brings at most 48 hours** for one place (#60; Ref-5) | Today and the next two days take two requests for each Point (FR-01). |
| C4 | **60 requests a minute and 100,000 datapoints an hour per account.** A datapoint is one value of one hour (#60; Ref-5) | The job sends at most 60 requests in any 61 seconds, one at a time. A slot that needs one attempt takes at most 155 requests and 11,088 datapoints (NFR-04). |
| C5 | **No terms for publishing TMD's data were found** (#60) | The owner checks the terms before the switch in production (#60). The footer names the Thai Meteorological Department and keeps the disclaimer of #12 (FR-23). |
| C6 | **Every request needs the token of one TMD account, and how long a token lasts is not documented** (#60, #61) | The token comes from the environment (NFR-05). HTTP 401 stops the attempt and the job at once, and the operator replaces the token (FR-02; runbook). The limits of C4 are per account, so only one fetch process runs at a time (TD-09; ADR 0002). |
| C7 | **TMD's daily forecast gives the day's highest temperature with the mean humidity of the whole day** (#60; Ref-5) | Only the hourly forecast is used: a Heat Index from that pair would be wrong (FR-08). |
| C8 | **History is an archived forecast, not a measurement** (glossary; #60) | The trend shows the last forecast kept for each past hour, and the page never claims to show observed weather (PRD §3 non-goals). |
| C9 | **TMD answers for the nearest point of its own model grid**, not for the exact coordinates asked (Ref-5) | The value of a Point is the value of the grid point nearest to it. |

**Imposed by other data owners:**

| # | Constraint | Consequence |
|---|---|---|
| C10 | **Province boundaries are CC BY-IGO and require attribution** (#4) | The footer credits กรมแผนที่ทหาร/OCHA (CC BY-IGO) (FR-23). |
| C11 | **The Department of Health criteria and advice are used as the mockup shows them, without change** (#1, #3) | Thresholds are fixed in the glossary; the advice wording is the mockup's, word for word, in `src/lib/advice.ts` (OQ-07). |
| C12 | **WeatherAPI's Free plan gives 3 days, today included, 100,000 requests a month and 10 requests a second for one account** (#87; [research](../research/weatherapi-free-plan.md)) | After midnight the new day after tomorrow has no value until the 00:00 fetch stores one (FR-16). The number of requests is limited (NFR-04). Each deployment needs its own account (runbook). |
| C13 | **WeatherAPI's terms require a credit by name and allow a forecast to be kept for at most 24 hours** (#87; same source) | The card and the footer name WeatherAPI.com (FR-16, FR-23). Values are hidden after 24 hours, deleted by the next fetch job, never kept as History and left out of the nightly backup (FR-05, NFR-10). The vzdump snapshot still holds them, which the owner must decide on (ADR 0008). |

**Imposed by the environment:**

- **One host, no cluster.** Docker Compose on one Proxmox LXC; the database is a SQLite file in a Docker volume (#1).
- **Public access only through Cloudflare Tunnel** (#1; CI1).

**Imposed by decision:**

- **Heat Index method.** Full NWS algorithm, computed by this system ([ADR 0001](../adr/0001-compute-heat-index-with-nws.md); #6).
- **Show 2 forecast days after today**, with the number of days as a setting of the page (#5, #60).
- **Fetch every hour on the hour, Asia/Bangkok** (#60, #67).
- **No stored computed results.** Heat Index and every aggregate are computed when read and cached until a newer fetch attempt ends or a Point expires (#9, #65; FR-27). The one exception is the day after tomorrow, whose highest Heat Index and temperature the fetch job stores for each Point (#87).
- **Stack, deployment and test tooling** decided in #1, #11 and #13 are owned by the TRD.

### 2.6 Assumptions and dependencies

| # | Assumption | Status | Source |
|---|---|---|---|
| A1 | TMD issues new forecasts often enough that an hourly fetch keeps the Current Forecast close to its latest one. | ⚠️ Unverified. TMD's answers carry no time of issue, so the page can say only when the data was fetched (glossary, Data Time). | #60 |
| A2 | An answer over the rate limit has HTTP status 429, with a `Retry-After` header in whole seconds. | ⚠️ Unverified. No real 429 has been seen. Without such a header the job waits 60 seconds; any other status would count as a failure of that Point. | #61, #64 |
| A3 | Phra Nakhon khet stands for Bangkok well enough. | Measured on two winter days: its Daily Max Heat Index was near the middle of the 50 khet (37.9 °C against 37.8, and 37.8 against 38.0), and some khet were 1 to 2 °C hotter. To be measured again in March–May. A hotter khet is not shown. | #10, #60, #62 |
| A4 | TMD's hourly forecast is nearer the weather at the Points than the first provider's was. | Measured on one day, 2026-12-16, against 49 TMD stations at most 10 km from a Point: at 19:00 the Heat Index was 0.8 °C too low on average, against 2.9 °C. Both were too low. | #60; ADR 0006 |
| A5 | The HDX `tha_admin1` boundaries join to every Province by `adm1_srcid` (77 of 77). | Measured 2026-12-13 on the downloaded file. Enforced by a test (NFR-20). | #4, #9 |
| A6 | A file that holds the 77 Points exists, with the columns `prov_code`, `iso`, `prov_th`, `dist_code`, `lat`, `lon`, `town_lat`, `town_lon`. | Verified 2026-12-13: `data/thai_mueang_and_bkk_khet_coordinates.csv` on `main` at 471251c has 126 rows, 77 `prov_code` values, 50 rows for Bangkok and 126 distinct `dist_code` values. Each point is the centroid of the district boundary, or an inner point (polylabel) where the centroid falls outside (its `point` column). `town_lat` and `town_lon` hold the town of each of the 76 other Provinces and are empty for Bangkok. The build takes the 77 Points from it and fails when a Province has none, two or no coordinate (#62). | #1, #16, #62, OQ-13 |

**Dependencies:**

- **WeatherAPI.com (Free plan)**: the only source of the day after tomorrow. When it fails, each Point keeps its last value for 24 hours, and then that day has no value. Nothing else on the page changes (#87).
- **TMD forecast API**: no fallback exists (S8; X8). A missed hour is absorbed by the next ones, as each Point keeps its values for 24 hours after its last successful fetch; when every Point has expired, the page shows the warning bar (FR-12, FR-22; #60, #65). TMD's uptime target: not known.
- **UptimeRobot (Free plan)**: the only alerting path; if it fails, nobody is told that `/health` fails (#13).
- **Cloudflare Tunnel**: the only public path to the page (#1).
- **OCHA HDX boundary file**: a static file simplified once and shipped with the application (#4, #7); the live HDX site is not needed at run time.
- **GHCR**: CI pushes the application image there and the operator deploys from it (#1, #13).

### 2.7 User documentation

| Artefact | Audience | Nature | Source |
|---|---|---|---|
| **Footer text** | General public | Normative copy (wording fixed in #12) | #12; FR-23 |
| **Runbook** | System operator | Operator guide: deployment, Cloudflare Tunnel details, backup, the release checklist | #1, #13 |
| **GitHub Release notes** | System operator, repository owner | Record of the release checklist results for each release that changes the UI or the fetch job | #13; NFR-13 |
| **`DESIGN.md`** | Developers | Design system: colour values and tokens | Written in #22, with the colour values (OQ-12) |

> **What is deliberately not written:** a calculation explainer for the public (X10); help pages or user accounts (X3).

### 2.8 Diagrams

Diagram sources are draw.io files in [`docs/specs/diagrams/`](diagrams/), stored as uncompressed XML with an exported PNG of the same name. Edit the `.drawio` file and export again; never edit the PNG.

#### 2.8.1 Use case diagram

It shows the two user classes of §2.3, the two system actors (the scheduler and UptimeRobot), and the use cases with the FRs that carry them. The note on "Read Department of Health advice" (OQ-07) and on "Set number of forecast days" (no application UI) are requirements-level facts; the layout is not.

![Use case diagram](diagrams/use-case.png)

*Source: [`diagrams/use-case.drawio`](diagrams/use-case.drawio).*

#### 2.8.2 Diagrams owned elsewhere

| Diagram | Owner |
|---|---|
| Entity-relationship | Backend Schema §1 |
| State diagram | App Flow §5 |
| Class diagram, end-to-end sequence, deployment | TRD §2 and §9 |

## 3. External Interface Requirements

### 3.1 User interfaces

**One public Thai-language page, laid out as a grid on large screens and as a single column on phones** (S9; #7, #92). Screens, routes and flows are in App Flow §3 and §4; this section holds only the UI rules that are requirements.

> **Requirement, not styling: Risk Level colours carry Risk Level only.** *A colour means one thing.* Red, orange, yellow and bright green follow the mockup for the four Risk Levels; grey is used for both "ปกติ" and "ไม่มีข้อมูล"; these colours are used for nothing else (#11).

> **Requirement, not styling: colour is never the only carrier of a Risk Level.** *Every badge says its Risk Level in words.* The badges for เตือนภัย and เฝ้าระวัง use dark text so they pass WCAG AA (#11, #13; NFR-23).

> **Requirement, not styling: "ปกติ" and "ไม่มีข้อมูล" share the grey but never the label.** *Missing is not safe.* A reader must be able to tell them apart by the words (US-12; #1, #9).

> **The actual colour values are in `DESIGN.md`**, not here (#11, #22; OQ-12).

**Copy.** All copy is Thai (S1). The footer wording of #12 is normative, with the weather line as #87 changed it. The advice wording is the mockup's, word for word (OQ-07). The register has the page title (OQ-11), the warning-bar text (OQ-17) and the date format (OQ-18). Load-bearing strings:

| Key | Carries |
|---|---|
| Producer line: "จัดทำโดย กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม กรมควบคุมโรค" | Who publishes the page (#12) |
| Criteria line: "เกณฑ์และคำแนะนำ: กรมอนามัย" | Source of the criteria and advice (#12) |
| Weather line: "ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com" | The two sources of the values on the page (#65, #87; C13). Plain text, no link |
| Card line: "ที่มา: WeatherAPI.com" | The source of the day after tomorrow, always on its card (#87) |
| Card label: "ข้อมูลถึง HH:00 น." | How far tomorrow's forecast reaches, when it is a Partial Day (#82) |
| Boundary line: "ขอบเขตจังหวัด: กรมแผนที่ทหาร/OCHA (CC BY-IGO)" | The attribution CC BY-IGO requires (C10; #12) |
| Disclaimer: "ข้อมูลนี้เป็นค่าคาดการณ์เพื่อเป็นข้อมูลทั่วไป อาจคลาดเคลื่อนจากสภาพจริง ไม่ควรใช้เป็นเกณฑ์เดียวในการตัดสินใจเรื่องความปลอดภัย โปรดติดตามประกาศของกรมอุตุนิยมวิทยา" | That the values are forecasts and not the sole basis for a safety decision (C5; #12) |
| Emergency line: "กรณีฉุกเฉิน โทร 1669" | Emergency number, text only (#7) |
| "ปกติ" | Province Heat Index below 27.0 °C, no Risk Level (glossary; #1) |
| "ไม่มีข้อมูล" | No data for the Province that day: its Point has expired or lacks an hour from 10:00 to 18:00, or tomorrow lacks an hour before its last one (#1, #9, #63, #65, #82) |

**CLI interfaces.** The fetch job is started by the scheduler, not by people (#1). `pnpm fetch:tmd` is that job: it fetches TMD, and WeatherAPI for the day after tomorrow, for all 77 Points (#64, #67, #87), and can also be run by hand. `pnpm smoke:tmd` calls the real TMD API for one Point and is run by hand before a release (#13, #61). `pnpm smoke:weatherapi` does the same for WeatherAPI (#87). All run only on the host or a developer machine, behind shell access.

### 3.2 Hardware interfaces

**None.** The system runs in containers on a Proxmox LXC (#1).

### 3.3 Software interfaces

| Interface | Direction | Contract |
|---|---|---|
| **TMD forecast API (NWP)** | Outbound, from the fetch job at each slot and from the smoke test | Base `https://data.tmd.go.th/nwpapi/v1`, with the account token as a Bearer token. `GET /forecast/location/hourly` returns the range of hours served now. `GET /forecast/location/hourly/at?lat=<lat>&lon=<lon>&fields=tc,rh&date=<YYYY-MM-DD>&hour=0&duration=<24 or 48>` returns, for each hour, `tc` (°C) and `rh` (%). Errors: 401 for a token TMD refuses (C6), 422 for a date outside the range (C1), 429 over the rate (C4; A2). No heat index and no time of issue (#61; Ref-5). |
| **WeatherAPI.com (Free plan)** | Outbound, from the fetch job at each slot and from its smoke test | `GET https://api.weatherapi.com/v1/forecast.json?key=<key>&q=<lat>,<lon>&days=3&aqi=no&alerts=no` returns, for each hour of three days, `temp_c` (°C) and `humidity` (%), among others. `heatindex_c` is not used. Errors: 401 and 403 for a key it refuses or a used-up quota, 429 over the rate (C12; #87). |
| **UptimeRobot (Free plan)** | Inbound, every 5 minutes | `GET /health`. HTTP 503 means unhealthy, 200 healthy (FR-24). UptimeRobot emails the operator when the check fails (#13). |
| **OCHA HDX COD-AB Thailand `tha_admin1`** | Build time, not at run time | Province boundaries, simplified to about 0.5% as TopoJSON (about 78 KB, about 28 KB gzip). Join key: `adm1_srcid` (`TH10` … `TH96`), whose last two digits are the `prov_code`. ⚠️ Never join by `adm1_pcode`: it is a sequence number (`THA.001`), not a Province code (#4; Ref-7). |
| **Point reference file** | Build time | 77 rows with `prov_code`, `iso`, `prov_th`, `dist_code`, `lat`, `lon` (#1), kept as a JSON or TS file in the repository (#9). Source: `data/thai_mueang_and_bkk_khet_coordinates.csv` on `main` (#16; A6). |

How each interface is implemented (mechanism, retries, error handling) is in TRD §7.

### 3.4 Communication interfaces

| # | Requirement | Source |
|---|---|---|
| CI1 | **The page is reachable by the public only through Cloudflare Tunnel**, on a subdomain of the same domain as as-dashboard, with its own tunnel. | #1 |
| CI2 | **Outbound HTTPS to the TMD API and to WeatherAPI, both from the fetch job, are the only run-time calls to outside data services.** The page makes no call to an outside site and has no outside links (X10). | #2, #12, #67, #87 |
| CI3 | **`/health` answers with an HTTP status that a generic monitor can read**: 503 for unhealthy, 200 for healthy, and the number of Provinces with no data in the body. | #9, #13 |
| CI4 | **Alerts reach the operator by email from UptimeRobot.** The recipient is configured in UptimeRobot, not in the repository. | #13 |

## 4. Functional Requirements

Each requirement below carries **Actor · Purpose · Pre-conditions · Post-conditions · Exception conditions · Alternate conditions · Workflow**, and a **Source** line tracing it to the PRD and to the issues, glossary or ADR.

### 4.1 FR-01: Fetch the forecast for every Point at each scheduled slot

**Actor:** Fetch job, started by the scheduler every hour on the hour, Asia/Bangkok (#67).

**Purpose:** Get the hourly weather that today's Risk Levels, the forecast cards and the later trend are computed from.

**Pre-conditions:**

- The TMD token is available to the fetch job from the environment, not from a file in the repository (NFR-05). The WeatherAPI key comes the same way and may be missing (#87).
- The slot still lacks at least one Point, has an attempt left and no attempt is running (FR-02).

**Post-conditions:**

- For every Point whose requests all succeeded, the hourly temperature and humidity that TMD has for today and the next two days are stored (FR-04), and the time of the fetch is recorded (FR-05).
- The attempt is recorded (FR-06).

**Exception conditions:**

- **Some Points fail** → they keep the values and the age they had, and the next attempt of the slot asks for them again (FR-02).
- **Every Point fails** → nothing is stored, and the attempt is recorded with its error (FR-06). The page keeps showing the values it has until each Point's forecast expires (FR-12).
- **HTTP 401: TMD refuses the token** → the attempt and the job stop at once, with no retry and a non-zero exit code (C6).
- **An answer does not have the expected shape, has an hour without a valid time, or has an hour outside the requested days** → the whole answer is refused and that Point counts as failed (#61).
- **An hour of an answer has no temperature or humidity that is a number, such as the `"data":[]` TMD sends for the last hours of its range** → that hour is left out, as an hour TMD does not have, and the other hours are kept (#81).
- **An hour of an answer has a temperature outside −50 to 60 °C or a humidity outside 0 to 100 %** → that hour is left out in the same way, because no weather has such a value (#89). The limits themselves are allowed. The Point still counts as fetched, and no retry asks for the hour. It keeps the value it had for that hour, if any. With none, a missing hour from 10:00 to 18:00 leaves its Province without a value today (FR-08).
- **TMD has no hour at all for a Point, or every hour is left out** → that Point counts as failed (#64, #89).

**The day after tomorrow, from WeatherAPI (#87; ADR 0008):**

- In the same job, and at the same time, one request to WeatherAPI for each Point asks for the day after tomorrow. A Point succeeds when the answer has `temp_c` and `humidity` for every hour from 10:00 to 18:00 of that day. Its highest Heat Index and temperature are then stored in place of its earlier ones.
- **An answer lacks one of those hours, has the wrong shape, or does not come** → that Point counts as failed and stores nothing. The next attempt of the slot asks again, and the Point keeps an earlier value for at most 24 hours (FR-12).
- **HTTP 401 or 403** → the WeatherAPI attempts of the slot end.
- **No key is set** → the job logs one line and fetches TMD as usual.
- **Whatever fails here** → TMD's values, its records (FR-06), the Data Time (FR-21), the warning bar (FR-22), `/health` (FR-24) and the exit code are the same as without the failure. The log shows it, without the key.
- The TMD hours of that day are still fetched and stored, because the day becomes tomorrow.

**Alternate conditions:**

- **Today, or another day, is outside the range TMD serves** → that day is not requested, and the hours already stored for it stay (C1; #64).

**Workflow:**

1. Ask TMD for the range of hours it serves.
2. For each Point the slot still lacks, request the days from today to two days ahead that are inside the range, in two requests of at most 48 hours each (C3), within the limit of NFR-04.
3. Leave out a Point with a failed request.
4. Store the hours of the other Points (FR-04), their fetch times (FR-05) and the result of the attempt (FR-06) together.
5. Retry what is still missing (FR-02).

> ⚠️ **The job always asks for today and the next two days.** The number of forecast days is a setting of the page only (FR-25; #60, #65).

> ⚠️ **A Point with one failed request is left out whole.** Storing the half that came would date the Point as fresh while some of its hours were old (#64).

**Source:** US-04, US-19, S6, S8 · glossary (Point, Scheduled Slot, Outlook) · ADR 0006, ADR 0008 · #1, #9, #60, #61, #62, #64, #67, #87

### 4.2 FR-02: Retry missing Points within the same slot

**Actor:** Fetch job.

**Purpose:** Recover from short provider failures without spending TMD's limits on Points that already succeeded.

**Pre-conditions:**

- An attempt of the current slot ended with at least one Point still missing.

**Post-conditions (success):**

- The retried Points join the same slot: the status and the Data Time count every Point the slot's attempts stored together (#60, #64, #65).

**Post-conditions (failure):**

- After the last attempt, a Point still missing keeps its earlier values until they expire, 24 hours after its last successful fetch. Then it is shown as "ไม่มีข้อมูล" (FR-12, FR-13).
- A job that ends with no Point stored in the slot, and with no attempt left to a later job, exits with a non-zero code (#67; ADR 0002).

**Exception conditions:**

- **HTTP 429** → the attempt waits as the `Retry-After` header says, or 60 seconds without a usable header, at most 5 times. When one more wait would pass its deadline, the attempt ends with what it has (#64; A2).
- **HTTP 401** → no retry (FR-01).
- **The hour is nearly over** → no attempt starts after minute 48:00 of the slot's hour, so the job ends before the next slot (#64, #67).

**Alternate conditions:**

- **A job started by hand finds the slot complete, its three attempts used, or an attempt running** → it sends no request and says why (#64).

**Workflow:**

1. Wait until 5 minutes after the last attempt ended.
2. Request only the Points the slot still lacks. A slot has at most 3 attempts.
3. Record each attempt (FR-06).

> ⚠️ **An attempt stops sending requests 10 minutes after it started, and each attempt starts at a different place in the list of Points.** A slow TMD therefore does not fail the same Points every time (#64).

**Source:** US-18, S12 · glossary (Scheduled Slot, Fetch Run) · ADR 0002 · #1 (retries within the same hour), #9 (only the failed Points), #60, #64, #67

### 4.3 FR-03: Keep each past day as History

**Actor:** Fetch job.

**Purpose:** Keep a permanent record of each past day, for the 5-day trend and for recomputing the Heat Index if the formula is corrected (ADR 0001).

**Pre-conditions:**

- The hours of the day were stored as forecast while the day was today or ahead (FR-04).

**Post-conditions:**

- When the day ends, the last value stored for each of its hours stays in the database without time limit. That record is History (glossary; #60).

**Exception conditions:**

- **No fetch stored an hour before it passed** → the hour stays missing, because TMD gives no past days (C2). A day that lacks an hour from 10:00 to 18:00 has no value for that Point (FR-08).

**Alternate conditions:**

- None.

**Workflow:**

1. Never request a day before today.
2. Never delete or change the hours of a past day.

> ⚠️ **History is the last forecast of each hour, not a measurement (C8).** No separate request or job fills it (#60, #67).

**Source:** US-05, S7 · glossary (History) · ADR 0006 · #9, #60, #64

### 4.4 FR-04: Store the two hourly weather values, merged by hour

**Actor:** Fetch job.

**Purpose:** Keep what the Heat Index needs and nothing more, and never lose an hour that the newest forecast no longer has.

**Pre-conditions:**

- Every request for the Point in this attempt succeeded (FR-01).

**Post-conditions:**

- For each hour TMD sent, the system holds the Point's `dist_code`, the instant (epoch), the Asia/Bangkok date worked out at write time, `temp_c` and `humidity`. A value stored earlier for the same Point and hour is replaced (#60, #64).
- An hour TMD did not send keeps its earlier value.

**Exception conditions:**

- **The process dies, or another attempt has taken over the slot, before the write** → nothing of the attempt is stored (#64; ADR 0002).

**Alternate conditions:**

- None.

**Workflow:**

1. Take `tc` and `rh` of each hour; work out the Asia/Bangkok date from the instant with the timezone database.
2. Write the hours of every Point that answered in one transaction, over the earlier values.

> ⚠️ **A newer forecast never removes hours. Do not "fix" this.** TMD's newest forecast may start in the afternoon. The morning hours kept from earlier fetches are what keep today's Daily Max Heat Index complete (#60; ADR 0006).

**Source:** US-17, S5 · glossary (Current Forecast) · ADR 0001, ADR 0006 · #6, #60, #64 · table and column names are owned by the Backend Schema

### 4.5 FR-05: Date each Point's forecast so that it expires after 24 hours

**Actor:** Fetch job.

**Purpose:** Let the page stop showing a forecast that nothing has refreshed for a day.

**Pre-conditions:**

- A Point was stored by an attempt (FR-04).

**Post-conditions:**

- The time when the Point's last answer arrived in that attempt is recorded. The Point's forecast expires 24 hours after its latest such time (P3; FR-12, FR-27).

**Exception conditions:**

- **The Point fails in later slots** → its time does not change, so its forecast grows older and expires (#60, #65).

**Alternate conditions:**

- None.

**Workflow:**

1. Record the time for each stored Point in the same transaction as its hours.

> ⚠️ **Expiry hides values, it does not delete them.** The expired hours of a past day are History (FR-03). An expired forecast for today or later is not shown (#60). **WeatherAPI values are the exception:** their terms allow 24 hours (C13), so every fetch job starts by deleting the older ones, even with no key set (#87).

**Source:** S7, S8 · glossary (Current Forecast) · #60, #64, #65, #87 · X14

### 4.6 FR-06: Record every fetch attempt

**Actor:** Fetch job.

**Purpose:** Tell the page which slot has enough Points, and give the operator a log.

**Pre-conditions:**

- A fetch attempt starts.

**Post-conditions:**

- One record per attempt holds: the scheduled slot, the attempt number (1–3), start and end times, the status, the number of Points this attempt stored, the number of Points the slot has after it, and the error. Records are kept without time limit (#9, #64).
- The status describes the slot after the attempt: `ok` when it has every Point, `failed` when it has none, `partial` otherwise (glossary, Fetch Run).
- The attempts of the WeatherAPI job are recorded in a table of their own, with the number of requests sent. They never count as Fetch Runs (#87).
- Errors for single Points are printed to the job's standard output and so reach the journal (#9).

**Exception conditions:**

- **The job stops before the attempt ends** → the record stays without a status. 12 minutes after its start it no longer blocks the next attempt, and it still counts as one of the three (#64; ADR 0002).

**Alternate conditions:**

- None.

**Workflow:**

1. Open the record, without a status, when the attempt starts.
2. Close it with the status, the counts and the error, in the same transaction as the values.

**Source:** US-11, US-18, S12, S13 · glossary (Fetch Run) · ADR 0002 · #9, #60, #64

### 4.7 FR-07: Compute the Heat Index of each hour with the NWS algorithm

**Actor:** Web server, when it reads data.

**Purpose:** Produce the same Heat Index the Thai Meteorological Department uses, so every Risk Level can be explained against the Department of Health criteria.

**Pre-conditions:**

- Hourly `temp_c` and `humidity` exist for a Point.

**Post-conditions:**

- The hour has a Heat Index in °C, computed as follows: convert to °F; compute the simple formula and, if its average with the temperature is below 80 °F, use it; otherwise use the Rothfusz regression, subtract the low-humidity adjustment when RH is below 13% and 80–112 °F, and add the high-humidity adjustment when RH is above 85% and 80–87 °F; convert back to °C (ADR 0001; #6; Ref-6).

**Exception conditions:**

- **`temp_c` or `humidity` is missing for an hour** → The Point has no value for that hour. A TMD hour with a value that is not a number, or that no weather has, is left out, so the Point keeps the value it had for that hour, if any (FR-01, FR-05, #81, #89). FR-08 says what a missing hour does to the day (OQ-26).

**Alternate conditions:**

- None.

**Workflow:**

1. Apply the algorithm above to each hour.

> ⚠️ **No heat index from a weather provider is used here. Do not "fix" this.** The first provider's had no documented formula and could change without notice, and TMD sends none (ADR 0001; #3, #6, #60).

**Source:** US-17, S5 · glossary (Heat Index) · ADR 0001 · #3, #6

### 4.8 FR-08: Compute the Daily Max Heat Index of each Point

**Actor:** Web server.

**Purpose:** Turn hourly values into the one daily value that the criteria classify.

**Pre-conditions:**

- Hourly Heat Index values exist for the Point on the Asia/Bangkok calendar day.

**Post-conditions:**

- When the Point has every hour from 10:00 to 18:00 of that day (nine hours, both ends included), its Daily Max Heat Index is the highest of all the hourly Heat Index values it has that day, the hours outside 10:00 to 18:00 included. The Point's highest temperature follows the same rule (#60, #63).

**Exception conditions:**

- **Any hour from 10:00 to 18:00 is missing** → the Point has no Daily Max Heat Index and no highest temperature for that day (#63), except for tomorrow as below.
- **Only hours outside 10:00 to 18:00 are missing** → the Point keeps its value, from the hours it has (#63).

**Alternate conditions:**

- **Tomorrow's forecast stops before 18:00, with no hour missing before its last one** → the day is a Partial Day, and its value is the highest of the hours it has (#82; ADR 0007).
- **The day after tomorrow** → the fetch job applies the 10:00 to 18:00 rule to WeatherAPI's hours and stores the highest value (FR-01). The day is never a Partial Day (#87).

**Workflow:**

1. Group hours by Asia/Bangkok date.
2. Leave out a day that lacks any hour from 10:00 to 18:00, unless it is a Partial Day.
3. Take the highest Heat Index.

> ⚠️ **Never compute it from the day's maximum temperature and average humidity. Do not "fix" this.** That pairs the afternoon temperature with the night humidity and overstates the risk: 36 °C at 70% gives 54.2 °C (อันตรายมาก), while the realistic 36 °C at 45% gives 41.0 °C (เตือนภัย) (#3, #6; Ref-6).

**Source:** US-01, US-17, S4, S5 · glossary (Daily Max Heat Index) · #3, #6, #60, #63, #82, #87

### 4.9 FR-09: Compute the Province Heat Index

**Actor:** Web server.

**Purpose:** Give each of the 77 Provinces one daily value.

**Pre-conditions:**

- A Daily Max Heat Index value exists for the Province's Point on that day.

**Post-conditions:**

- Every Province has the Daily Max Heat Index of its single Point (#62).

**Exception conditions:**

- **The Province's Point has no data** → the Province has no Province Heat Index and is shown as "ไม่มีข้อมูล" (#9).

**Alternate conditions:**

- None.

**Workflow:**

1. Map each Point to its Province from the reference data (P7).
2. Take the value of that Point.

**Source:** US-01, US-02, S3 · glossary (Province, Province Heat Index) · #1, #62 · X2

### 4.10 FR-10: Classify the Risk Level

**Actor:** Web server.

**Purpose:** Put each Province into a Department of Health category, with the shown number always matching its colour.

**Pre-conditions:**

- The Province has a Province Heat Index.

**Post-conditions:**

- The Province Heat Index is rounded half-up to one decimal place, and the rounded value is the one shown and classified (ADR 0001; #6).
- The Risk Level is เฝ้าระวัง for 27.0–32.9, เตือนภัย for 33.0–41.9, อันตราย for 42.0–51.9 and อันตรายมาก for 52.0 and above. Below 27.0 there is no Risk Level and the Province is shown in grey as "ปกติ" (glossary; #1).

**Exception conditions:**

- **No Province Heat Index** → no Risk Level; the Province is "ไม่มีข้อมูล", not "ปกติ" (FR-09; US-12).

**Alternate conditions:**

- None.

**Workflow:**

1. Round half-up to one decimal (41.95 → 42.0 → อันตราย; 41.94 → 41.9 → เตือนภัย; 32.95 → 33.0 → เตือนภัย) (#6).
2. Compare the rounded value with the thresholds.

> ⚠️ **Rounding happens before classifying, and half-up, not to even. Do not "fix" this.** Otherwise a shown 42.0 could carry the เตือนภัย colour (ADR 0001).

**Source:** US-01, US-12, US-17, S4 · glossary (Risk Level) · ADR 0001 · #1, #3, #6

### 4.11 FR-11: Compute the National Heat Index

**Actor:** Web server.

**Purpose:** Give one value for the whole country for the cards, the forecast and the trend.

**Pre-conditions:**

- Province Heat Index values exist for the day.

**Post-conditions:**

- The National Heat Index is the mean of the 77 Province Heat Index values before rounding, and the result is then rounded half-up to one decimal place (glossary; #6).

**Exception conditions:**

- **One or more Provinces have no Province Heat Index for the day** → they are left out of the mean, which is taken over the Provinces that have a value (#19). The glossary says the same (OQ-15).

**Alternate conditions:**

- None.

**Workflow:**

1. Average the unrounded Province Heat Index values.
2. Round the mean half-up to one decimal place.

> ⚠️ **It is a mean, not a maximum. Do not "fix" this.** The glossary rules out "National max". The prototype's label "ดัชนีความร้อนสูงสุด (เฉลี่ยทั้งประเทศ)" follows the mockup (#7).

**Source:** US-03, US-04, US-05, S2 · glossary (National Heat Index) · #1, #6, #19

### 4.12 FR-12: Choose the values that may be shown

**Actor:** Web server.

**Purpose:** Show each Point's newest values, and never a forecast that is too old.

**Pre-conditions:**

- A page request or a health check arrives.

**Post-conditions:**

- Each Point's Current Forecast may be shown up to and including 24 hours after the Point's last successful fetch, and not after. This holds for today and tomorrow. Past days stay (FR-17) (#60, #65).
- A Point that a slot failed to fetch keeps the values it had until then. Points of different ages are shown together (#60, replaces #9).
- A newer fetch replaces only the hours it brings, so a fetch in the evening does not lower today's highest values (#60, #65).
- The day after tomorrow comes from WeatherAPI only. A Point's value for it may be shown up to and including 24 hours after its fetch, and never on another day. Every other value comes from TMD (#65, #87).
- Only the 77 current Points count (#62).

**Exception conditions:**

- None.

**Alternate conditions:**

- **No Point was fetched from TMD in the last 24 hours** → no value from TMD is shown for today or tomorrow (FR-22).

**Workflow:**

1. Find each Point's last successful fetch.
2. Use the stored hours of the Points whose fetch is at most 24 hours old.

**Source:** US-11, US-12, S12 · ADR 0008 · #1, #60, #62, #65, #87

### 4.13 FR-13: Show today's Risk Level map

**Actor:** General public (unauthenticated).

**Purpose:** Show at a glance which Provinces face which risk today.

**Pre-conditions:**

- None.

**Post-conditions:**

- A map of Thailand's 77 Provinces shows each Province in the colour of today's Risk Level, in grey for "ปกติ" and in grey for "ไม่มีข้อมูล", with a legend (#1, #7).
- Today means the current Asia/Bangkok date; its values come from the Current Forecast (#1: "วันนี้ใช้ค่าคาดการณ์").
- A choice in the map's title band offers "ทั่วประเทศ" (the whole country, the default) and the six Regions. A Region fills the map, which keeps its size. Every Province of the Region lies inside, and the others stay visible but faded (#92, #97).
- The choice changes the map only, not the rest of the page or the text table of FR-26, and a reload brings back "ทั่วประเทศ" (#97).

**Exception conditions:**

- **No unexpired Point** → every Province is grey "ไม่มีข้อมูล" and the warning bar shows (FR-22).

**Alternate conditions:**

- **The Dashboard Image** → the whole country, without the choice of a Region (#97).

**Workflow:**

1. Compute today's Risk Level for each Province (FR-07 to FR-10).
2. Draw the map and the legend.

> ⚠️ **The map shows today only. There is no day selector, free zoom, pan, basemap or tile layer** (#7; X5, X6). It zooms only to a Region (#97).

**Source:** US-01, US-12, US-23, S2, S4, S11, S12 · #1, #7, #9, #92, #97 · X5, X6

### 4.14 FR-14: Show a Province's details on the map

**Actor:** General public.

**Purpose:** Let a reader check one Province without a table.

**Pre-conditions:**

- The map is shown.

**Post-conditions:**

- Pointing at or tapping a Province shows its name, Province Heat Index, Risk Level and maximum temperature (#7).
- Tapping the same Province again pins the details, and tapping again unpins them (#7).
- The details point at the place pressed and stay inside the map, also when the map is zoomed to a Region (#97).
- A change of Region keeps a pinned Province that lies in the new Region or when the whole country shows. It drops any other pin, and any details that are not pinned (#97).
- A faded Province outside the zoomed Region shows and pins its details like any other, and the map stays zoomed (#97).

**Exception conditions:**

- **The Province has no data** → the details say "ไม่มีข้อมูล".

**Alternate conditions:**

- None.

**Workflow:**

1. Show the details on point or tap.
2. Toggle the pin on a second tap.

> **A Province's maximum temperature** is the highest `temp_c` of all the hours its Point has that day, once every hour from 10:00 to 18:00 is there (FR-08; OQ-19).

**Source:** US-02, US-23, S11 · #7, #92, #97

### 4.15 FR-15: Show today's national cards

**Actor:** General public.

**Purpose:** Give the overall picture at a glance.

**Pre-conditions:**

- None.

**Post-conditions:**

- One card shows today's National Heat Index with a Risk Level badge (FR-11; #19); another shows today's maximum temperature for the country (#1, #7).
- Two more cards show how many Provinces are at อันตรายมาก and how many at อันตราย today, 0 included. Each count equals the number of Provinces with that Risk Level on the map (#92, #93).

**Exception conditions:**

- **No Province has a value today** → all four cards show "—" and "ไม่มีข้อมูล", never a count of 0 (FR-22; #93).

**Alternate conditions:**

- None.

**Workflow:**

1. Compute today's National Heat Index and the country's maximum temperature, and count the Provinces at each Risk Level.
2. Show the four cards.

> **The country's maximum temperature** is the mean of the maximum temperatures of the Provinces with data (OQ-08).

> ⚠️ **A Risk Level for the National Heat Index is decided in #14 and #19, but the glossary defines Risk Level for a Province Heat Index only** (OQ-20).

**Source:** US-03, S2 · glossary (National Heat Index, Dangerous Province) · #1, #7, #14, #19, #92, #93

### 4.16 FR-16: Show the forecast cards

**Actor:** General public.

**Purpose:** Let readers plan the coming days.

**Pre-conditions:**

- None.

**Post-conditions:**

- One card per configured forecast day after today shows that day's National Heat Index and its Risk Level (FR-11, FR-25; #14, #19). The default is 2 days (#5).
- The card of the day after tomorrow always shows "ที่มา: WeatherAPI.com", also when it has no value (#87).
- When tomorrow is a Partial Day, its card shows "ข้อมูลถึง HH:00 น.", the earliest last hour among the Provinces with a value (#82).

**Exception conditions:**

- **No Province has a Province Heat Index for a forecast day** → the card shows "—" and "ไม่มีข้อมูล", and shows a value again once a fetch brings one (#63, #82).
- **WeatherAPI has no value for the day after tomorrow** → the same, even when TMD has the whole day (#87). This is so after midnight until the 00:00 fetch has stored the new day (C12).

**Alternate conditions:**

- **The forecast days are set to 0 or 1** → no card or one card (FR-25).

**Workflow:**

1. For each forecast day, compute the National Heat Index from the Points that may be shown (FR-12).
2. Show one card per day.

**Which days:** #60 decided on today and the next two days (OQ-10). Today is on the national card (FR-15), so the forecast cards show tomorrow, from TMD, and the day after, from WeatherAPI (#87).

> ⚠️ **At midnight a day moves from WeatherAPI to TMD, so its value can change although the forecast did not.** The owner accepts it. The two sources are not adjusted to each other (#87; ADR 0008).

**Source:** US-04, US-19, S6 · ADR 0007, ADR 0008 · #1, #5, #7, #14, #19, #63, #65, #82, #87 · X7, X8

### 4.17 FR-17: Show the 5-day trend

**Actor:** General public.

**Purpose:** Show whether the heat is rising or falling.

**Pre-conditions:**

- None.

**Post-conditions:**

- A line chart shows the National Heat Index of each of the past 5 days, computed from the TMD hours kept of those days, whatever the age of their Points (#1, #20, #65).
- A day has a point only when at most 10 Provinces lack a Province Heat Index for it (FR-08, FR-09; PR #33; #63). A day with no hours kept therefore has none (#9).

**Exception conditions:**

- **No past day is stored yet** (the day of the first TMD fetch) → the past days are empty and only today and the forecast days have values. The chart then gains one day a day (#65).

**Alternate conditions:**

- None.

**Workflow:**

1. For each of the 5 days, compute the National Heat Index from the hours kept of that day.
2. Plot the days that have a value.

> ⚠️ **The 5 days are the past 5 days; today is not one of them** (#20, "5 วันที่ผ่านมา"; OQ-09). #14 says a day without complete history has no point; the owner set the limit at 10 Provinces on PR #33.

**Source:** US-05, S7 · #1, #9, #14, #20, #63, #65 · X14

### 4.18 FR-18: Show the Province Ranking and locate its Provinces

**Actor:** General public.

**Purpose:** Let readers find the hottest Provinces quickly and see where they are, also on a day when no Province is dangerous.

**Pre-conditions:**

- None.

**Post-conditions:**

- A table shows the first ten Provinces of the Province Ranking, whatever their Risk Level, each with its rank, name, Province Heat Index and Risk Level badge (#92, #93).
- Choosing a name in the table highlights that Province on the map (#7).
- The button "ดูเพิ่มเติม" under the table opens a dialog with all 77 Provinces: the whole ranking, then the Provinces with no value, without a rank and as "ไม่มีข้อมูล", in the system's Province order (#94).
- Choosing a name in the dialog closes it and pins that Province on the map. A Province that is already pinned stays pinned (#94).
- Pinning a Province outside the zoomed Region from the table or the dialog brings the whole country back on the map (#92, #97).
- The close button and Escape close the dialog, and the focus returns to "ดูเพิ่มเติม". An Escape that closes the dialog keeps the pin on the map (#94).

**Exception conditions:**

- **Fewer than ten Provinces have a value today** → the table shows only those (#93).
- **No Province has a value today** → the section says "ไม่มีข้อมูล" (#93), without the button (#94).

**Alternate conditions:**

- **The Dashboard Image** → the same table, without the hint on how to choose a name (#93) and without the button (#94).

**Workflow:**

1. Order today's Provinces that have a value by Province Heat Index, the highest first.
2. Show the first ten; highlight a Province on the map when its name is chosen.
3. Show all 77 in the dialog when the reader presses "ดูเพิ่มเติม".

> **Provinces with the same Province Heat Index after rounding keep the system's Province order.** A Province whose Point has expired is not in the ranking (#93). The table and the map work by touch, mouse and keyboard (#21).

**Source:** US-06, US-07, US-23, S2, S11 · glossary (Province Ranking) · #1, #7, #21, #92, #93, #94, #97

### 4.19 FR-19: Show the Department of Health criteria and advice

**Actor:** General public.

**Purpose:** Tell readers how to protect themselves at each Risk Level.

**Pre-conditions:**

- None.

**Post-conditions:**

- The page shows each Risk Level with its range and the Department of Health advice, worded as the mockup shows it, without change (#1, #3).

**Exception conditions:**

- None.

**Alternate conditions:**

- None.

**Workflow:**

1. Show the criteria and advice table; on phones it becomes one card per Risk Level (#7).

> **The advice is for two audiences, "ประชาชนทั่วไป" and "กลุ่มเสี่ยงและผู้ปฏิบัติงานกลางแจ้ง", in the mockup's own words** (`src/lib/advice.ts`; OQ-07).

**Source:** US-08, US-09, S2, S4 · #1, #3, #7

### 4.20 FR-20: Show the emergency number 1669

**Actor:** General public.

**Purpose:** Tell readers whom to call in a heat emergency.

**Pre-conditions:**

- None.

**Post-conditions:**

- The page shows "กรณีฉุกเฉิน โทร 1669" as text. On phones it is in the footer (#7).

**Exception conditions:**

- None.

**Alternate conditions:**

- None.

**Workflow:**

1. Show the emergency line.

> ⚠️ **1669 is text only: no button, no `tel:` link, not fixed on screen. Do not "fix" this** (#7; X13).

**Source:** US-10, S2 · #7 · X13

### 4.21 FR-21: Show when the data was last updated

**Actor:** General public.

**Purpose:** Keep readers from acting on outdated information.

**Pre-conditions:**

- None.

**Post-conditions:**

- The page shows "ข้อมูลล่าสุด" with the Data Time near its title: the latest slot that fetched at least 67 of the 77 Points, over all its attempts (#7, #60, #65).

**Exception conditions:**

- **No slot ever fetched 67 Points** → the page shows no "ข้อมูลล่าสุด" (#65).

**Alternate conditions:**

- **The warning bar shows** (FR-22) → "ข้อมูลล่าสุด" still shows, so readers see how old the last data is (#65).

**Workflow:**

1. Find the latest slot with at least 67 Points and show its time, as "13 ธ.ค. 2569 06:00 น.".

**Source:** US-11 · #7, #19, #60, #65

### 4.22 FR-22: Warn when no current forecast is left

**Actor:** General public.

**Purpose:** Tell readers plainly that the page has no current data, instead of showing an empty or misleading page.

**Pre-conditions:**

- No Point may be shown: every Point's last successful fetch is more than 24 hours old, or there was none (FR-12).

**Post-conditions:**

- A full-width warning bar at the top of the page explains that the system could not fetch data (#7, #9).
- Every Province is grey "ไม่มีข้อมูล" (#9). The past days of the trend and "ข้อมูลล่าสุด" stay (#65).

**Exception conditions:**

- None.

**Alternate conditions:**

- **At least one Point may be shown** → no warning bar; Provinces without a value are "ไม่มีข้อมูล", even when all 77 are, because their days lack hours (#65).

**Workflow:**

1. When no Point may be shown, show the bar and grey every Province.

> ⚠️ **The bar does not appear just because the latest slot failed or is still being fetched. Do not "fix" this.** #13's first rules (24 hours, then "after 08:00 with no data for today") were replaced in #9 by "no unexpired forecast left".

> **The bar says** "ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้" (OQ-17).

**Source:** US-11, US-12, S12 · #9 (replaces #13) · #7, #60, #65

### 4.23 FR-23: Show the footer with producer, sources and disclaimer

**Actor:** General public.

**Purpose:** Name the producer and the sources, meet the data terms and licences, and keep readers from over-relying on the numbers.

**Pre-conditions:**

- None.

**Post-conditions:**

- The footer shows, in this wording and with no links: the producer line, the criteria line, the weather line, the boundary line and the disclaimer listed in §3.1 (#12).

**Exception conditions:**

- None.

**Alternate conditions:**

- **The wording is changed later** → the new wording must still name the Thai Meteorological Department and WeatherAPI.com as the sources of the weather data, carry a disclaimer that the data is general and uncertain, not the sole basis for safety decisions, and that readers are to follow the official meteorological service, and credit the CC BY-IGO boundaries (#12).

**Workflow:**

1. Show the footer on every page view.

> ⚠️ **The weather line is "ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com", not the mockup line "แหล่งข้อมูลอุตุนิยมวิทยา: กรมอุตุนิยมวิทยา".** The data comes from TMD since #65, and that of the day after tomorrow from WeatherAPI.com since #87, but the Risk Levels are the project's own calculation (#12; X11). **There is no calculation section and no "ค่าคาดการณ์" label on the cards or the map** (#12; X10).

**Source:** US-15, US-16, S10 · #4, #12, #65, #87 · X10, X11

### 4.24 FR-24: Report health at `/health`

**Actor:** Uptime monitor (UptimeRobot), on behalf of the system operator.

**Purpose:** Let the operator learn about failed fetches before the page goes blank.

**Pre-conditions:**

- None.

**Post-conditions (unhealthy):**

- The endpoint answers HTTP 503 when no Point may be shown (FR-12), when no Scheduled Slot ever fetched the 67 Points that set a Data Time (FR-21), when the Data Time is more than 3 hours old, or when more than 10 Provinces have no data (#9, #65, #66).
- The JSON body's `problems` names every one of these causes that holds, each with its own name: `no-forecast`, `no-data-time`, `stale` and `missing-provinces` (#66).

**Post-conditions (healthy):**

- Otherwise it answers HTTP 200 with a JSON body that holds the Data Time (`dataTime`) and the number of Provinces with no data (#9, #13, #14, #18).
- Before the first successful fetch, it answers HTTP 503 (#15).
- Only TMD's data counts. A WeatherAPI failure never changes the answer (#87).

**Exception conditions:**

- **The server cannot read the database** → what it answers is a design matter for TRD §7; no source decides it.

**Alternate conditions:**

- None.

**Workflow:**

1. Read the Data Time and the number of Provinces without data.
2. Answer 503 or 200.

> ⚠️ **The 3-hour limit is for hourly fetches** (#60, #66). It replaces the 13 hours of #9, which were for two fetches a day and had replaced the rules in #13. One missed slot does not reach it; after two in a row, `/health` answers 503 from the next hour until a slot gets 67 Points again.

**Source:** US-18, S13 · #9, #13, #14, #15, #18, #60, #65, #66, #87

### 4.25 FR-25: Set the number of forecast days without changing code

**Actor:** System operator.

**Purpose:** Set how many forecast days the page shows, with no code change.

**Pre-conditions:**

- The operator can change the application's configuration on the host.

**Post-conditions:**

- The page shows the configured number of days after today, 0, 1 or 2 (FR-16). The default is 2 (#5).

**Exception conditions:**

- **A number above 2, or not a whole number** → the web server does not start, and its message names `FORECAST_DAYS`. Both sources are fetched for at most 2 days after today (#65, #87).

**Alternate conditions:**

- **0 or 1** → the page reads no WeatherAPI value, and none affects its cache or the Dashboard Image (#87).

**Workflow:**

1. The operator changes the setting and restarts or redeploys as the runbook says.

**Source:** US-19, S6 · #5, #65, #87 · X7

### 4.26 FR-26: Give the map's information in text

**Actor:** General public using a screen reader or only a keyboard.

**Purpose:** Make sure no reader is shut out by the map.

**Pre-conditions:**

- None.

**Post-conditions:**

- The Risk Level of every Province can be read without the map, from the Province list or from a text alternative to the map; the SVG map may be hidden from assistive technology (#13, #14, #21).
- Every interactive part works with the keyboard only (#14, #21).
- Every badge names its Risk Level in words (#13).

**Exception conditions:**

- None.

**Alternate conditions:**

- None.

**Workflow:**

1. Expose the Province list's information to assistive technology.

> ⚠️ **The table of FR-18 names only the ten hottest Provinces, and its dialog the others only once it is open (#94), so the page needs the text alternative.** #21 settles the requirement (all 77 readable, checked through the accessibility tree); App Flow settles its form (OQ-22).

**Source:** US-14, S14 · #13, #14, #21

### 4.27 FR-27: Compute on read and cache until the data changes

**Actor:** Web server.

**Purpose:** Avoid storing results that would go out of date with their forecast, and keep page requests fast.

**Pre-conditions:**

- A page request arrives.

**Post-conditions:**

- Heat Index, Daily Max, Province and National Heat Index and Risk Levels are computed from stored hourly data and held in the process's memory; no table stores them (#9). The one exception is the day after tomorrow: the fetch job computes and stores each Point's Daily Max, and the page computes the rest on read (#87).
- The cache is discarded and recomputed when a newer fetch run or a newer WeatherAPI attempt has finished, when the Asia/Bangkok day changes, or when any one Point's value passes its 24 hours (FR-12), without waiting for a new fetch run (#65).

**Exception conditions:**

- None.

**Alternate conditions:**

- None.

**Workflow:**

1. On each request, look up the latest finished fetch run and the latest finished WeatherAPI attempt.
2. If either differs from the cached one, the day has changed or a Point has expired since, recompute.

**Source:** S5, S7 · #9, #65, #87

### 4.28 FR-28: Compare the Regions

**Actor:** General public, Public health staff.

**Purpose:** Let readers see which Region is hotter today.

**Pre-conditions:**

- Province Heat Index values exist for today (FR-09, FR-12).

**Post-conditions:**

- Every Province is in one of six Regions: เหนือ (9), กลาง (22), อีสาน (20), ตะวันออก (7), ตะวันตก (5) and ใต้ (14). `src/lib/reference/regions.ts` holds the list of #92.
- A Region Heat Index is the mean of the unrounded Province Heat Indexes of the Region's Provinces with a value, then rounded half-up to one decimal place and classified (FR-10).
- A bar chart shows the six Regions in the order above. The axis starts at 0, each value is over its bar, and each bar has the map's colour for its Risk Level.
- A screen reader gets each Region's value and Risk Level from a table.
- The Dashboard Image has the same chart.

**Exception conditions:**

- **Fewer than half of a Region's Provinces have a value today** → the Region has no value, and the chart says "ไม่มีข้อมูล" in place of its bar. The least number of Provinces is 5 for เหนือ, 11 for กลาง, 10 for อีสาน, 4 for ตะวันออก, 3 for ตะวันตก and 7 for ใต้.

**Alternate conditions:**

- None.

**Workflow:**

1. Average the unrounded Province Heat Index values of each Region that has enough of them.
2. Round and classify each mean, and draw the bars.

**Source:** US-21, S2 · glossary (Region, Region Heat Index) · #92, #95

### 4.29 FR-29: Count the Provinces at each level

**Actor:** General public, Public health staff.

**Purpose:** Let readers see how many Provinces are at each level today.

**Pre-conditions:**

- Risk Levels exist for today (FR-10, FR-12).

**Post-conditions:**

- A bar chart shows how many Provinces are at each level, in the order ปกติ, เฝ้าระวัง, เตือนภัย, อันตราย, อันตรายมาก. A level without a Province shows 0. The bars are drawn as in FR-28.
- The numbers for อันตราย and อันตรายมาก are those of the count cards (FR-15).
- A screen reader gets each level's number from a table.
- The Dashboard Image has the same chart.

**Exception conditions:**

- **Some Provinces have no value today** → a line under the chart says how many, for example "ไม่มีข้อมูล 3 จังหวัด". That number and the bars add up to 77.
- **No Province has a value today** → the card says only "ไม่มีข้อมูล".

**Alternate conditions:**

- **Every Province has a value today** → there is no line under the chart.

**Workflow:**

1. Count today's Provinces at each level, and those without a value.
2. Draw the bars, and the line when a Province has no value.

**Source:** US-22, S2 · glossary (Risk Level) · #92, #96

## 5. Non-functional Requirements

Each carries a **Measure** (how you would know it holds) and a **Source**. How the design meets each one is in TRD §5; how the data model meets privacy and retention is in Backend Schema §7.

### 5.1 Performance and capacity

#### NFR-01: Page weight

**Requirement.** The page's JavaScript must be at most **150 KB gzip**, and the whole page, including the boundary file and the fonts, at most **400 KB gzip**.

**Measure.** A CI check sums the gzip size of the built page's JavaScript and of all its resources and fails above either limit.

**Source:** US-13, S9, S14 · #13, #24

#### NFR-02: Server render time

**Requirement.** The server must render the page in at most **500 ms** with data for all 77 Points.

**Measure.** A CI check renders the page against seeded data for all 77 Points and fails above 500 ms; the image is not pushed.

**Source:** US-13 · #13, #24

#### NFR-03: Largest Contentful Paint

**Requirement.** LCP must be at most **2.5 s** on an emulated Moto G Power over 4G.

**Measure.** Lighthouse run by hand before each release that changes the UI; the result is recorded in the GitHub Release (NFR-13).

**Source:** US-13 · #13

#### NFR-04: Request rate and limits of TMD and WeatherAPI

**Requirement.** The fetch job must send TMD at most **60 requests in any 60 seconds**, the limit for the whole account, and stay under **100,000 datapoints an hour** (C4). A slot that one attempt completes uses 155 requests and at most 11,088 datapoints (77 Points × 72 hours × 2 values), and a slot's three attempts together at most 33,264 (#60, #64). To WeatherAPI, the job must send at most **10 requests in any second** and **134 requests a slot**, over all the slot's attempts. A month of 31 days has 744 slots, so a month stays at or below 99,696 of the 100,000 the plan allows, whatever fails (C12; #87).

**Measure.** Tests of the fetch job against fake servers count the requests and their rate.

> **Bangkok has one Point, not 50 (#62).** With 50, a slot would need 98 more requests, about 1.6 minutes. A khet hotter than Phra Nakhon is not shown.

**Source:** S8 · ADR 0008 · #2, #9, #10, #60, #61, #62, #64, #87

Capacity for visitors (expected users, peak load) has no source (OQ-24).

### 5.2 Security

#### NFR-05: The TMD token and the WeatherAPI key stay out of the repository and CI

**Requirement.** The TMD token must be read from the environment only, and on the server only the `fetch` service may receive it, not `web` (#67). It must never be written to any file in the repository, to CI, to research samples or to a log. The same holds for the WeatherAPI key (`WEATHERAPI_KEY`), which is also never written to the database or to an error message, although WeatherAPI takes it in the URL (#87). CI holds neither and makes no real API call. No key, email address or token of any kind is in the repository.

**Measure.** A secret scan of the repository finds no token and no key; the CI configuration has no secret of TMD or WeatherAPI, and CI checks that the image without a token stops with the variable's name (#67); fetch tests use recorded fixtures and a fake server (NFR-18).

**Source:** S8 · #8, #10, #13, #14, #17, #23, #67, #87

#### NFR-06: The alert recipient stays out of the repository

**Requirement.** The email address that receives alerts must be set in UptimeRobot only, never in the repository.

**Measure.** A search of the repository finds no recipient address in configuration or runbook.

**Source:** US-18 · #13

#### NFR-07: Public access only through the tunnel

**Requirement.** The page must be reachable from the internet only through Cloudflare Tunnel (CI1).

**Measure.** From outside, a scan of the host's public address finds no open port of the application.

**Source:** S1 · #1

### 5.3 Privacy and data protection

No source sets a privacy requirement. The system has no login and no user accounts (X3) and stores only weather data (FR-04). Whether the page may use analytics, cookies or other visitor tracking is not decided (OQ-23).

### 5.4 Availability and reliability

#### NFR-08: One missed slot does not empty the page

**Requirement.** With a fetch every hour and a 24-hour validity, the page must still show current values after a missed slot, and must show the warning bar only when every Point's last successful fetch is more than 24 hours old (#60).

**Measure.** A test seeds fetch runs with controlled fetch times (the clock is a dependency) and checks the page before and after 24 hours.

**Source:** US-11, S12 · #9, #13, #60

#### NFR-09: Health is checked every 5 minutes

**Requirement.** UptimeRobot must check `/health` every **5 minutes** and email the operator when it fails.

**Measure.** The UptimeRobot monitor's settings show a 5-minute interval and an email contact; a forced 503 produces an email.

**Source:** US-18, S13 · #13

#### NFR-10: Nightly backup

**Requirement.** The database must be copied every night with `sqlite3 .backup` into a volume inside the LXC, which the vzdump snapshot then includes. The copy must hold no WeatherAPI value, because the volume keeps copies for several nights and the terms allow 24 hours (C13; #87).

**Measure.** The backup file has no row in the WeatherAPI tables. The backup file's date is from the last night and it opens with `sqlite3` even when taken while the web server writes; the latest vzdump of the LXC contains it; the runbook describes the restore (#23). The volume keeps the newest 7 copies. The runbook asks for a restore test before the first release and after each major change (OQ-27).

**Source:** S13 · #1, #23, #87

#### NFR-11: History is kept and reviewed at 1 GB

**Requirement.** History and the fetch log must be kept without time limit; the retention must be reviewed when the database file exceeds **1 GB**.

**Measure.** A query shows that the oldest day in the database is the day of the first fetch; the runbook or monitoring names the 1 GB review point.

**Source:** S7 · #9

### 5.5 Auditability

#### NFR-12: Every fetch attempt is traceable

**Requirement.** Every fetch attempt must leave a record (FR-06), and every single-Point error must appear in the job's output in the host journal.

**Measure.** After a test run with forced failures, the fetch log has one record per attempt with the right status, and the journal has one line per failed Point.

**Source:** US-18 · #9

#### NFR-13: Release checks are recorded

**Requirement.** Before each deploy of a version that changes the UI or the fetch job, the runbook checklist (smoke tests of TMD and WeatherAPI, Lighthouse, manual accessibility check) must be done and its results recorded in that version's GitHub Release.

**Measure.** Each such GitHub Release has the three results.

**Source:** US-13, US-14 · #13

### 5.6 Internationalisation and localisation

#### NFR-14: Thai only

**Requirement.** All page text must be Thai, except proper names the sources keep in Latin script (for example OCHA, CC BY-IGO).

**Measure.** An end-to-end test lists visible text nodes and finds none in another language beyond the allowed names.

**Source:** S1 · glossary · #1, #12

#### NFR-15: Asia/Bangkok calendar days, no fixed offset

**Requirement.** Every calendar day must be the Asia/Bangkok day, worked out with the timezone database; no fixed +7 offset may appear in the code. Tests must run with `TZ=UTC`.

**Measure.** CI runs with `TZ=UTC`; tests around midnight Asia/Bangkok assign hours to the right date; a code search finds no hard-coded +7 offset.

**Source:** glossary (Daily Max Heat Index) · #9, #13

### 5.7 Maintainability and evolvability

#### NFR-16: CI gates before an image is pushed

**Requirement.** `pnpm check` (svelte-check), `pnpm lint` (prettier and eslint), `pnpm test` (vitest on a real temporary SQLite file, drizzle not mocked) and `pnpm test:e2e` (Playwright on a real build, in Chromium, Firefox and WebKit with an iPhone profile) must all pass before an image is pushed to GHCR. Map and chart are checked through the DOM, for example each Province path's colour against its Risk Level; there are no screenshot tests. No coverage percentage is set; the TRD names the behaviours that must have tests.

**Measure.** The CI workflow runs the four commands and pushes only when all pass.

**Source:** US-17 · #13

#### NFR-17: Evidence that the Heat Index is right

**Requirement.** Tests must check: (1) independent reference values computed outside the code from the NWS SR 90-23 equations, several per branch (simple formula, Rothfusz, low-humidity and high-humidity adjustments), within **±0.01 °C**, each fixture row naming its source; (2) the whole NWS heat index table within **±0.6 °F**; (3) the Department of Health Phrae example, 35.8 °C at 79% → **59.5 °C**; (4) Risk Level boundaries at 26.9/27.0, 32.9/33.0, 41.9/42.0 and 51.9/52.0 and half-up rounding (32.95 → 33.0); (5) Bangkok's Province Heat Index from Phra Nakhon khet alone, though rows of other khet exist; (6) the National Heat Index as the mean of 77 Provinces.

**Measure.** The test suite contains each of the six groups and passes in CI.

> ⚠️ **No test compares the result with a provider's heat index.** TMD sends none (#60).

**Source:** US-17, S4, S5 · ADR 0001 · #6, #13

#### NFR-18: Fetch tests without the real API

**Requirement.** The fetch job must be tested with fixtures recorded from real TMD answers against a fake HTTP server. The tests must cover success, three attempts, a partly filled slot, a refused token (401), the rate limit (429) and malformed answers. Playwright's global setup must run the real fetch entry point against the fake server into a temporary database. `pnpm smoke:tmd`, which calls the real TMD API for one Point, is run by hand before a release (#61, #67). The WeatherAPI part has a fake server of its own. Its tests must also cover 401, 403, 429, a timeout, malformed answers and an answer that lacks an hour, and must show that TMD's results stay the same. `pnpm smoke:weatherapi` is its smoke test (#87).

**Measure.** Each case exists as a test and passes in CI, which makes no call to TMD or WeatherAPI.

**Source:** US-18 · #13, #61, #64, #87

#### NFR-19: Migrations add only, unless the owner orders a drop

**Requirement.** Both the web server and the fetch job must run database migrations at start. A migration must only add: it must not drop or rename a table or column that the previous image still uses. The one exception needs all three of these: the owner's decision in an issue, a backup kept outside the nightly rotation, and runbook steps for the way back. SQLite must run in WAL mode with a `busy_timeout`.

> ⚠️ **`0003_drop_weatherapi` is the only migration that used the exception (#68).** It deleted the three tables of the first provider. The two WeatherAPI tables of #87 are new ones. The way back to an earlier version is that backup with the old image, not the migrated database (runbook section 8).

**Measure.** Review of each migration; a test migrates a database of the version before and checks that every row of the tables that stay is unchanged.

**Source:** S8 · #9, #60, #68

#### NFR-20: Reference data is checked

**Requirement.** A test must check that the reference data has **77 Points** and **77 Provinces**, one Point each, with Bangkok's at Phra Nakhon khet, and that every `prov_code` matches an `adm1_srcid` in the boundary file.

**Measure.** The test exists and passes in CI.

**Source:** S3 · #4, #9

### 5.8 Usability

#### NFR-21: Accessibility

**Requirement.** The page must meet **WCAG 2.2 AA**.

**Measure.** axe-core runs in the Playwright tests on a large screen and at 360 px, both with data and with the warning bar, with no AA violation; before each release that changes the UI, a manual check with keyboard only and with VoiceOver or TalkBack passes (NFR-13).

**Source:** US-14, S14 · #13, #24

#### NFR-22: Phones and browsers

**Requirement.** The whole page must work on screens **360 px** wide and wider, on Chrome for Android, Safari on iOS 16 and later, and the latest two versions of Chrome, Edge and Firefox on desktop. At widths up to 760 px the layout is a single column (#7).

**Measure.** Playwright runs on Chromium, Firefox and WebKit (iPhone profile), including a 360 px viewport, with no horizontal scrolling and every section present.

**Source:** US-13, S9 · #7, #13

#### NFR-23: Risk Level is never colour alone

**Requirement.** Every Risk Level badge must carry the Risk Level's name in text; text on the เตือนภัย and เฝ้าระวัง badges must be dark enough to pass WCAG AA contrast.

**Measure.** An end-to-end test reads each badge's text; axe-core's contrast check passes.

**Source:** US-12, US-14, S14 · #11, #13

## 6. Others

### 6.1 Glossary

[`GLOSSARY.md`](../../GLOSSARY.md) is **canonical** and is not restated here. This is a one-line index, with the words the glossary explicitly rules out.

| Term | One line | *Avoid* |
|---|---|---|
| **Point** (จุดพิกัด) | The one latitude/longitude whose weather stands for a Province: its town, or for Bangkok the centre of Phra Nakhon khet. | Station, location, site |
| **Province** (จังหวัด) | One of the 77 provinces, including Bangkok. Each has exactly one Point. | Region, area |
| **Heat Index** (ดัชนีความร้อน) | Apparent temperature in °C from air temperature and relative humidity by the NOAA/NWS method, per hour at a Point. | Feels-like, apparent temp, the provider's heat index |
| **Daily Max Heat Index** | Highest hourly Heat Index at a Point over one Asia/Bangkok calendar day that has every hour from 10:00 to 18:00, or of a Partial Day. | |
| **Province Heat Index** | A Province's Daily Max Heat Index: the value at its Point. | |
| **National Heat Index** (ค่าเฉลี่ยทั้งประเทศ) | Mean of the Province Heat Indexes of one day, over the Provinces that have one. | National max, country heat index |
| **Risk Level** (ระดับความเสี่ยง) | Department of Health category of a Province Heat Index rounded to one decimal: เฝ้าระวัง, เตือนภัย, อันตราย, อันตรายมาก; none below 27.0. | Alert level, severity, danger level |
| **Scheduled Slot** (รอบดึงข้อมูล) | The scheduled time of a fetch: every hour on the hour, Asia/Bangkok. | Run time, batch |
| **Fetch Run** | One attempt to fetch every Point a slot still lacks, recorded with the status `ok`, `partial` or `failed`. At most three in a slot. | Job, sync |
| **Current Forecast** (พยากรณ์ปัจจุบัน) | For each Point and hour, the TMD value from the latest fetch that had that hour. It expires 24 hours after the Point's last successful fetch. | Forecast Set, batch, snapshot |
| **Outlook** (การคาดการณ์) | The National Heat Index of today and the next two days. The day after tomorrow comes from WeatherAPI.com only. | Forecast trend, prediction, ค่าพยากรณ์ |
| **Partial Day** (วันที่ข้อมูลยังไม่ครบ) | Tomorrow, when its forecast stops before 18:00 with no hour missing before its last one. | Provisional value, ค่าเบื้องต้น, preliminary forecast |
| **Covered Until** (ข้อมูลถึง) | The last hour of a Partial Day that the forecast holds. | Forecast horizon, cut-off |
| **Data Time** (ข้อมูลล่าสุด) | The latest slot that fetched at least 67 of the 77 Points from TMD. | Forecast time, issue time |
| **History** (ข้อมูลย้อนหลัง) | The last Current Forecast value of each hour of a past day. An archived forecast, not a measurement. | Actuals, observations |

**Abbreviations.** NWS: US National Weather Service. NOAA: US National Oceanic and Atmospheric Administration. TMD: Thai Meteorological Department (กรมอุตุนิยมวิทยา). DoH: Department of Health (กรมอนามัย). HDX: OCHA Humanitarian Data Exchange. COD-AB: Common Operational Dataset, Administrative Boundaries. LCP: Largest Contentful Paint. WAL: SQLite write-ahead logging. GHCR: GitHub Container Registry. LXC: Linux container.

### 6.2 Traceability matrix

#### 6.2.1 Functional requirements

Screens and flows: App Flow §3 and §4 (SC-nn, FL-nn). TD-nn: TRD §4. Tables: the names decided in #60, #64 and #87; the Backend Schema owns them.

| ID | Requirement | PRD (US / S) | `GLOSSARY.md` | Issues | ADRs / TD | Screens / Flows | Tables |
|---|---|---|---|---|---|---|---|
| FR-01 | Fetch forecast at each slot | US-04, US-19, S6, S8 | Point, Scheduled Slot | #1, #9, #60, #61, #62, #64, #67, #87 | 0006, 0008; TD-07, TD-08, TD-09, TD-10, TD-14, TD-21 | | `point_hour`, `point_fetch`, `hourly_fetch_run`, `weatherapi_point_day`, `weatherapi_fetch_run` |
| FR-02 | Retry missing Points | US-18, S12 | Scheduled Slot, Fetch Run | #1, #9, #60, #64, #67 | 0002; TD-09 | | `point_fetch`, `hourly_fetch_run` |
| FR-03 | Keep each past day as History | US-05, S7 | History | #9, #60, #64 | 0006; TD-06 | | `point_hour` |
| FR-04 | Store two hourly values, merged by hour | US-17, S5 | Current Forecast | #6, #60, #64 | 0001, 0006; TD-02, TD-03, TD-04, TD-06 | | `point_hour` |
| FR-05 | Date each Point's forecast | S7, S8 | Current Forecast | #60, #64, #65, #87 | 0006, 0008; TD-02, TD-05, TD-06, TD-21 | | `point_fetch`, `weatherapi_point_day` |
| FR-06 | Record every fetch attempt | US-11, US-18, S12, S13 | Fetch Run | #9, #60, #64, #87 | 0002; TD-02, TD-06, TD-09, TD-19, TD-21 | | `hourly_fetch_run`, `weatherapi_fetch_run` |
| FR-07 | NWS Heat Index per hour | US-17, S5 | Heat Index | #3, #6 | 0001; TD-04 | |  |
| FR-08 | Daily Max Heat Index | US-01, US-17, S4, S5 | Daily Max Heat Index, Partial Day | #3, #6, #60, #63, #82, #87 | 0007, 0008; TD-04, TD-21 | |  |
| FR-09 | Province Heat Index | US-01, US-02, S3 | Province, Province Heat Index | #1, #62 | TD-10, TD-14 | |  |
| FR-10 | Classify Risk Level | US-01, US-12, US-17, S4 | Risk Level | #1, #3, #6 | 0001; TD-04 | |  |
| FR-11 | National Heat Index | US-03, US-04, US-05, S2 | National Heat Index | #1, #6, #19 | |  | |
| FR-12 | Choose the values that may be shown | US-11, US-12, S12 | | #1, #60, #62, #65, #87 | 0008; TD-03, TD-06, TD-19, TD-21 | SC-01, FL-01, FL-02 | `point_hour`, `point_fetch`, `weatherapi_point_day` |
| FR-13 | Today's Risk Level map | US-01, US-12, US-23, S2, S4, S11, S12 | Risk Level | #1, #7, #9, #92, #97 | TD-11 | SC-01, FL-01 | |
| FR-14 | Province details on the map | US-02, US-23, S11 | | #7, #92, #97 | TD-11 | SC-01, FL-01, FL-05 | |
| FR-15 | National cards | US-03, S2 | National Heat Index, Dangerous Province | #1, #7, #14, #19, #92, #93 | | SC-01, FL-02 | |
| FR-16 | Forecast cards | US-04, US-19, S6 | Outlook, Partial Day, Covered Until | #1, #5, #7, #14, #19, #63, #65, #82, #87 | 0007, 0008; TD-07, TD-21 | SC-01, FL-02 | `point_hour`, `point_fetch`, `weatherapi_point_day` |
| FR-17 | 5-day trend | US-05, S7 | | #1, #9, #14, #20, #63, #65 | TD-06, TD-12 | SC-01, FL-02 | `point_hour` |
| FR-18 | Province Ranking | US-06, US-07, US-23, S2, S11 | Province Ranking, Risk Level | #1, #7, #21, #92, #93, #94, #97 | TD-11 | SC-01, FL-03, FL-05 | |
| FR-19 | Criteria and advice | US-08, US-09, S2, S4 | Risk Level | #1, #3, #7 | | SC-01, FL-04 | |
| FR-20 | Emergency number 1669 | US-10, S2 | | #7 | | SC-01, FL-04 | |
| FR-21 | Last update time | US-11 | | #7, #19, #60, #65 | | SC-01, FL-02 | `hourly_fetch_run` |
| FR-22 | Warning when no current forecast | US-11, US-12, S12 | | #7, #9, #13, #60, #65 | | SC-01, FL-01, FL-02 | `point_fetch` |
| FR-23 | Footer | US-15, US-16, S10 | | #4, #12, #65, #87 | TD-11, TD-21 | SC-01, FL-04 | |
| FR-24 | `/health` | US-18, S13 | | #9, #13, #14, #15, #18, #60, #65, #66 | TD-18, TD-20 | SC-02, FL-06 | `hourly_fetch_run`, `point_fetch`, `point_hour` |
| FR-25 | Forecast days setting | US-19, S6 | | #5, #65 | TD-07 | FL-07 | |
| FR-26 | Map information in text | US-14, S14 | | #13, #14, #21 | | SC-01, FL-05 | |
| FR-27 | Compute on read, cache until the data changes | S5, S7 | | #9, #65, #87 | TD-05, TD-19, TD-21 | | `hourly_fetch_run`, `point_fetch`, `weatherapi_fetch_run`, `weatherapi_point_day` |
| FR-28 | Region Heat Index chart | US-21, S2 | Region, Region Heat Index, Risk Level | #92, #95 | TD-12, TD-14 | SC-01 | |
| FR-29 | Chart of the Provinces at each level | US-22, S2 | Risk Level | #92, #96 | TD-12 | SC-01 | |

#### 6.2.2 Non-functional requirements

| ID | Requirement | PRD (US / S) | `GLOSSARY.md` | Issues | ADRs / TD | Met by (TRD §5) |
|---|---|---|---|---|---|---|
| NFR-01 | Page weight | US-13, S9, S14 | | #13, #24 | TD-11, TD-12, TD-13 | TRD §5 |
| NFR-02 | Server render time | US-13 | | #13, #24 | TD-01, TD-05 | TRD §5 |
| NFR-03 | LCP | US-13 | | #13 | | TRD §5 |
| NFR-04 | Request rate and limits of TMD and WeatherAPI | S8 | | #2, #9, #10, #60, #61, #62, #64, #87 | TD-07, TD-08, TD-09, TD-10, TD-21 | TRD §5 |
| NFR-05 | TMD token and WeatherAPI key out of repo and CI | S8 | | #8, #10, #13, #14, #17, #23, #67, #87 | | TRD §5 |
| NFR-06 | Alert recipient out of repo | US-18 | | #13 | | TRD §5 |
| NFR-07 | Public access only through tunnel | S1 | | #1 | TD-15 | TRD §5 |
| NFR-08 | One missed slot does not empty the page | US-11, S12 | | #9, #13, #60 | TD-06, TD-08 | TRD §5 |
| NFR-09 | Health checked every 5 minutes | US-18, S13 | | #13 | TD-18 | TRD §5 |
| NFR-10 | Nightly backup | S13 | | #1, #23, #87 | TD-02, TD-16 | TRD §5 |
| NFR-11 | History kept, reviewed at 1 GB | S7 | | #9 | TD-06 | TRD §5 |
| NFR-12 | Every fetch attempt traceable | US-18 | | #9 | TD-09, TD-19 | TRD §5 |
| NFR-13 | Release checks recorded | US-13, US-14 | | #13 | TD-15 | TRD §5 |
| NFR-14 | Thai only | S1 | (purpose line) | #1, #12 | | TRD §5 |
| NFR-15 | Asia/Bangkok days, no fixed offset | | Daily Max Heat Index | #9, #13 | TD-06, TD-17 | TRD §5 |
| NFR-16 | CI gates | US-17 | | #13 | TD-03, TD-15, TD-17 | TRD §5 |
| NFR-17 | Heat Index evidence | US-17, S4, S5 | Heat Index, Risk Level | #6, #13 | 0001; TD-04, TD-17 | TRD §5 |
| NFR-18 | Fetch tests without real API | US-18 | | #13, #61, #64, #87 | TD-17 | TRD §5 |
| NFR-19 | Migrations add only, unless the owner orders a drop | S8 | | #9, #60, #68 | TD-02, TD-03 | TRD §5 |
| NFR-20 | Reference data checked | S3 | Point, Province | #4, #9 | TD-11, TD-14, TD-17 | TRD §5 |
| NFR-21 | WCAG 2.2 AA | US-14, S14 | | #13, #24 | TD-13, TD-17 | TRD §5 |
| NFR-22 | Phones and browsers | US-13, S9 | | #7, #13 | TD-17 | TRD §5 |
| NFR-23 | Risk Level never colour alone | US-12, US-14, S14 | Risk Level | #11, #13 | TD-13 | TRD §5 |

#### 6.2.3 Coverage the other way: every PRD item and closed issue lands somewhere

| Item | Subject | Lands in |
|---|---|---|
| US-01 | Today's Risk Level map | FR-08, FR-09, FR-10, FR-13 |
| US-02 | Province details | FR-09, FR-14 (OQ-19) |
| US-03 | National cards | FR-11, FR-15 (OQ-08, OQ-20) |
| US-04 | Forecast | FR-01, FR-11, FR-16 (OQ-10, OQ-25) |
| US-05 | 5-day trend | FR-03, FR-11, FR-17 (OQ-09) |
| US-06 | Hottest Provinces | FR-18 (OQ-21) |
| US-07 | Locate a Province from the ranking | FR-18 |
| US-08 | Department of Health advice | FR-19 (OQ-07) |
| US-09 | Advice for at-risk groups and outdoor workers | FR-19 (OQ-07) |
| US-10 | 1669 | FR-20 |
| US-11 | Last update and no current forecast | FR-06, FR-12, FR-21, FR-22, NFR-08 (OQ-17, OQ-18) |
| US-12 | No data apart from "ปกติ" | FR-10, FR-12, FR-13, FR-22, NFR-23 |
| US-13 | Phones | NFR-01, NFR-02, NFR-03, NFR-13, NFR-22 |
| US-14 | Screen reader and keyboard | FR-26, NFR-13, NFR-21, NFR-23 (OQ-22) |
| US-15 | Producer and sources | FR-23 |
| US-16 | Disclaimer | FR-23 |
| US-17 | NWS Heat Index | FR-04, FR-07, FR-08, FR-10, NFR-16, NFR-17 |
| US-18 | Operator alert | FR-02, FR-06, FR-24, NFR-06, NFR-09, NFR-12, NFR-18 |
| US-19 | Forecast days as a setting | FR-16, FR-25 |
| US-20 | Public health staff can explain each value | FR-07, FR-08, FR-09, FR-11, FR-17 |
| US-21 | Compare the Regions | FR-28 |
| US-22 | Count the Provinces at each level | FR-29 |
| US-23 | Zoom the map to a Region | FR-13, FR-14, FR-18 |
| S1 | Public Thai page, no login | NFR-07, NFR-14 (OQ-11) |
| S2 | Nine sections | FR-11, FR-13, FR-15, FR-16, FR-18, FR-19, FR-20, FR-28, FR-29 |
| S3 | 77 Provinces, 77 Points | FR-09, NFR-20 (OQ-13) |
| S4 | Department of Health criteria | FR-08, FR-10, FR-13, FR-19, NFR-17 (OQ-07) |
| S5 | NWS Heat Index | FR-04, FR-07, FR-08, FR-27, NFR-17 |
| S6 | 2 forecast days, configurable | FR-01, FR-16, FR-25 (OQ-10) |
| S7 | Trend from history only | FR-03, FR-05, FR-17, FR-27, NFR-11 (OQ-09) |
| S8 | TMD, and WeatherAPI for the day after tomorrow | FR-01, FR-05, NFR-04, NFR-05, NFR-19 |
| S9 | Layout for large screens and phones | NFR-01, NFR-22 (screens: App Flow) |
| S10 | Footer | FR-23 |
| S11 | Map interaction | FR-13, FR-14, FR-18 |
| S12 | Missing and outdated data | FR-02, FR-06, FR-12, FR-13, FR-22, NFR-08 |
| S13 | Operator alert | FR-06, FR-24, NFR-09, NFR-10 |
| S14 | Phones and assistive technology | FR-26, NFR-01, NFR-21, NFR-23 (OQ-22) |
| #1 (open) | Map: scope and decisions so far | §1.3, C10, C11, FR-01, FR-02, FR-09 to FR-13, FR-15 to FR-19, NFR-07, NFR-10, NFR-14 (OQ-04, OQ-07) |
| #2 | The first weather provider | Replaced by #60; what stays is the disclaimer, FR-23 |
| #3 | Department of Health formula | FR-07, FR-08, FR-10, FR-19 |
| #4 | Province boundaries | C10, §3.3, FR-23, NFR-20 |
| #5 | Forecast days | FR-16, FR-25 |
| #6 | Compute the Heat Index ourselves | FR-04, FR-07, FR-08, FR-10, FR-11, NFR-17 |
| #7 | Layout and interaction | FR-13, FR-14, FR-15, FR-16, FR-18, FR-19, FR-20, FR-21, FR-22, NFR-22 |
| #8 | Live checks of the first provider | No longer needed since #60 (OQ-14) |
| #9 | Schema and retention (tables replaced by #60 and #64) | FR-01 to FR-06, FR-09, FR-12, FR-17, FR-22, FR-24, FR-27, NFR-08, NFR-11, NFR-12, NFR-15, NFR-19, NFR-20 |
| #10 (replaced by #62) | Bangkok Points on the first provider's grid | §1.3, A3 |
| #11 | Chart, SQLite, design system | §3.1, NFR-23; stack in TRD (OQ-12) |
| #12 | Attribution and disclaimer | §3.1, FR-23 |
| #13 | Tests and quality targets | FR-24, FR-26, NFR-01 to NFR-03, NFR-05, NFR-06, NFR-08, NFR-09, NFR-13, NFR-15 to NFR-18, NFR-21 to NFR-23 |
| #14 | Spec: first version (synthesis of #1 to #13) | §1.1, §2.3, FR-01, FR-02, FR-15, FR-16, FR-17, FR-24, FR-26, NFR-05 |
| #15 | Walking skeleton | FR-24 |
| #16 | Heat Index, Risk Level, reference data | A6, §3.3, NFR-17, NFR-20 |
| #17 | Tracer bullet: fetch and map | FR-01, FR-13, FR-14, NFR-05 |
| #18 | Fetch resilience, data states, `/health` | FR-01, FR-02, FR-12, FR-22, FR-24 |
| #19 | National cards and forecast | FR-11, FR-15, FR-16, FR-21 |
| #20 | 5-day trend | FR-17 |
| #21 | Dangerous Provinces list and map interaction | FR-14, FR-18, FR-26 |
| #22 | Design system, layout, advice table, footer | §3.1, FR-19, FR-20, FR-23 (OQ-12) |
| #23 | Deploy and operations | NFR-05, NFR-09, NFR-10, NFR-13 |
| #24 | CI quality gates | NFR-01, NFR-02, NFR-21 |
| #60 | Hourly forecasts from TMD instead of the first provider | §2.1, §2.4, §2.5 (C1–C9), §2.6, FR-01 to FR-08, FR-12, FR-21 to FR-24, NFR-04, NFR-08 |
| #61 | TMD client, rate limit and smoke test | §3.3, C1, C4, C6, A2, FR-01, NFR-18 |
| #62 | One Point per Province, at its town | §1.3, P5, A3, FR-01, FR-09, FR-12, NFR-04 (OQ-16) |
| #63 | A day needs every hour from 10:00 to 18:00 | FR-08, FR-16, FR-17 (OQ-25, OQ-26) |
| #64 | Hourly TMD fetch job | FR-01 to FR-06, NFR-04, NFR-18 (OQ-29, OQ-39 to OQ-44) |
| #65 | The page reads TMD data | §2.1 (P3, P4, P6), §3.1, FR-12, FR-15 to FR-17, FR-21 to FR-25, FR-27 (OQ-18, OQ-45, OQ-50) |
| #66 | `/health` limits and causes, the slot in the image's name | FR-24 (OQ-31) |
| #67 | Switch the scheduled job to TMD | FR-01, FR-02, NFR-05 |
| #68 | Remove the first provider's job and data | NFR-19, version 0.6 of this document |
| #82 | The Partial Day, now for tomorrow only | §3.1, FR-08, FR-16 |
| #87 | The day after tomorrow from WeatherAPI | §1.1, §1.3, §2.1, §2.4, §2.5 (C12, C13), §2.6, §3.1, §3.3, §3.4, FR-01, FR-05, FR-06, FR-08, FR-12, FR-16, FR-23 to FR-25, FR-27, NFR-04, NFR-05, NFR-10, NFR-13, NFR-18 |
| #92, #93 | New layout, count cards, Province Ranking | §2.2, §3.1, FR-15, FR-18, FR-26 |
| #94 | The dialog with all 77 Provinces | FR-18, FR-26 |
| #95 | Region Heat Index chart | §2.2, FR-28 |
| #96 | Chart of the Provinces at each level | §2.2, FR-29 |
| #97 | Zoom of the map to a Region | §2.2, FR-13, FR-14, FR-18 |

*(No gaps in numbering: FR-01 to FR-29, NFR-01 to NFR-23, OQ-01 to OQ-51.)*

### 6.3 Accepted risks

Every item here was **put explicitly, weighed, and adopted. None is an oversight.** This section is for the repository owner and the producer.

| # | Risk | Exposure | Response / where it is carried |
|---|---|---|---|
| — | **No risk is recorded as accepted by a named person.** The sources record decisions, not risk acceptances. Proposed risks are listed in this version's delivery report for the repository owner to accept or reject. | — | ⚠️ **No response on record.** |

**Smaller accepted costs, recorded so they are not rediscovered:** 2 forecast days after today, not 3 (#5, #60) · Bangkok read at Phra Nakhon khet alone, although another khet may be hotter (#62) · no screenshot tests (#13) · no coverage percentage (#13) · a past hour that no fetch stored stays missing, because TMD gives no past days (#60) · no stored computed results, recomputed on read (#9).

**Retired decisions.** ~~Three forecast days after today~~: withdrawn 2026-12-13 (#5). ~~Fetch once a day, then two times a day~~: replaced by every hour (#9, #60). ~~A second request that fills the day before~~: replaced by keeping the hours of each past day (#60, #67). ~~Warning bar after 24 hours, then after 08:00 with no data for today~~: replaced by "no unexpired forecast left" (#13, #9). ~~History from a separate archive of the provider~~: replaced by the last forecast kept of each past hour (#9, #60).

### 6.4 Open questions

As of 2026-12-17. **No open question blocks the build.** Questions marked **Answered** have an answer in a source or in the code and wait for the owner to close them. OQ-28 to OQ-51 came from the TRD, the Backend Schema and the App Flow. **This is the single open-question register for the PRD, SRS, TRD, Backend Schema and App Flow.** Other documents cite OQ-nn at the point it affects them.

| ID | Question | Raised in | Owner | Consequence of the answer | Source |
|---|---|---|---|---|---|
| **OQ-01** | What problem does the dashboard solve, for whom, with what evidence? What is the impact if not solved, and why now? | PRD §1, §2 | unnamed (product owner) | Fills PRD §2 and SRS §1.1; may change priorities. **Narrowed 2026-12-13 by #14, not closed:** #14 states the problem and adds public health staff as users; evidence, impact and why now are still missing, PRD v0.2 now reflects #14. | `GLOSSARY.md`; #14 |
| **OQ-02** | What measurable goals and success metrics (current value, target, measurement date) does the product have? | PRD §1, §3 | unnamed (product owner) | Could add NFRs (for example usage or reach targets). | none |
| **OQ-03** | What is the MoSCoW priority of each user story US-01 to US-19? | PRD §5 | unnamed (product owner) | Orders the build and the tickets; no FR changes. | none |
| **OQ-04** | What milestones and target dates apply (first release; when infographic export X1 is picked up)? | PRD §6.3, §7 | unnamed (product owner) | Plans releases; no FR changes. | #1 (X1 "after the first version") |
| **OQ-05** | Who is the document owner and approver of the PRD (and of this document set)? | PRD header, §8 | unnamed | Needed before any document can move from Draft to Approved. | none |
| **OQ-06** | Who is the system operator who deploys the system and receives the `/health` alerts, and how many are there? | PRD §4; SRS §2.3 | unnamed | Fills §2.3; sets the UptimeRobot contact (NFR-09). | #1, #13 |
| **OQ-07** | Where is the mockup image (source of the 7 sections, the criteria and the advice wording)? What is the exact advice wording, and is advice given for two audiences, "ประชาชนทั่วไป" and "กลุ่มเสี่ยงและผู้ปฏิบัติงานกลางแจ้ง", as the prototype shows? | PRD §4, US-08, US-09, S4; SRS FR-19, C11 | unnamed (product owner) | Blocks the advice content of FR-19; decides whether US-09 is real. **Answered in the code, checked 2026-12-17: the page has the wording of the owner's mockup, word for word, for both audiences (`src/lib/advice.ts`).** The image itself is not in the repository. | #1, #3; prototype; #22 |
| **OQ-08** | How is the country's maximum temperature on the card defined? The glossary has no term; the prototype uses the mean of the Province maximum temperatures. | PRD US-03, S2; SRS FR-15 | unnamed | Defines the second card of FR-15; may need a glossary term. **Answered in the code, checked 2026-12-17: the mean of the Provinces' maximum temperatures, over the Provinces with data, rounded to one decimal after the mean. The card is titled "อุณหภูมิสูงสุดเฉลี่ย" (#93).** | #1, #7; prototype; #19 |
| **OQ-09** | Is today one of the 5 days of the trend? The prototype ends the 5 days with today, but #9 says the trend uses history only, and today has no history. | PRD US-05, S7; SRS FR-17 | unnamed | Decides whether the trend has 5 history days or 4 plus a forecast point. **Answered 2026-12-13 by #20 ("5 วันที่ผ่านมา", history only): the past 5 days, today not included. The owner closes it.** | #1, #9, #20; prototype |
| **OQ-10** | Which days does the forecast section show? #5 says "2 วันข้างหน้า (พรุ่งนี้และอีก 2 วัน)", which can read as 2 or 3 days; #1 Notes still say "คาดการณ์ 3 วัน"; #1 Decisions, #7 and the prototype show tomorrow and the day after. | PRD US-04, S6; SRS FR-16 | unnamed | Sets the default of FR-25 and the content of FR-16; **Answered 2026-12-16 by #60: today and the next two days. A setting above 2 is refused (#65).** | #1, #5, #7, #60 |
| **OQ-11** | What is the Thai page title? The prototype variants use different titles. | PRD S1 | unnamed | Copy only. **Answered in the code, checked 2026-12-17: "ดัชนีความร้อนรายจังหวัด", for the page title and its heading.** | prototype |
| **OQ-12** | What are the actual colour values of the Risk Levels, grey and the navy primary colour, and who writes `DESIGN.md`? | SRS §3.1, §2.7 | unnamed | Needed for the UI and the contrast check (NFR-23). **Answered 2026-12-13 by #14 and #22: `DESIGN.md` has the colour values.** | #11, #14, #22 |
| **OQ-13** | Where is the coordinate file of the Points (columns `prov_code`, `iso`, `prov_th`, `dist_code`, `lat`, `lon`), and what is its source? It is not in the repository. | SRS §3.3, A6, NFR-20 | unnamed | Blocks the reference data (P7) and NFR-20. **Answered 2026-12-13: the file is on `main` at 471251c as `data/thai_mueang_and_bkk_khet_coordinates.csv` (#16; A6). The owner closes it.** | #1, #9, #10, #16 |
| **OQ-14** | Issue #8 asked what the first provider's free account returns for past days and beyond its limits. | SRS A1, A2 (before v0.6), FR-25 | repository owner (#8) | **Answered 2026-12-16 by #60: the question fell away with that provider.** A number of forecast days above 2 is refused since #65. | #8, #60, #65 |
| **OQ-15** | When some Provinces have no Province Heat Index for a day, is the National Heat Index the mean of the available Provinces, or is there no value? The first glossary said "the mean of all 77". This affects the card, the forecast and the trend. | SRS FR-11, FR-15, FR-16, FR-17 | unnamed | Without an answer a day that only some Provinces have has no defined national value. **Answered 2026-12-13 by #19: Provinces with no data are not counted in the mean. Answered 2026-12-14 by the owner on PR #33: a trend day has a point only when at most 10 Provinces lack a value for it. The glossary (National Heat Index, Trend) states both. Nothing is still open; the owner closes it.** | glossary; #9, #19, PR #33 |
| **OQ-16** | When some but not all of Bangkok's 50 Points have no data, is Bangkok's Province Heat Index the highest of the available Points, or "ไม่มีข้อมูล"? | SRS FR-09 | unnamed | Using available Points can understate Bangkok (#10: the highest cell changes hourly); "no data" can grey Bangkok for one failed khet. **Answered 2026-12-16 by #62: Bangkok has one Point, so this case no longer exists.** | glossary; #9, #10 |
| **OQ-17** | What is the Thai wording of the warning bar (and of any note on Provinces with no data)? The prototype's text is not a decision. | SRS FR-22, §3.1 | unnamed | Copy only. **Answered in the code, checked 2026-12-17: the bar says "ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้", and a Province with no data says "ไม่มีข้อมูล".** | #9; prototype |
| **OQ-18** | Which time is shown as "last updated" (scheduled slot, start or end of the successful attempt), and how are dates and times shown (Buddhist or Gregorian era, format) on the update line, the forecast cards and the trend axis? | SRS FR-21, §1.2 | unnamed | Copy and formatting; affects tests. **Answered by #60 and #65 for which time: the Data Time, the slot's own time.** **The formats are answered in the code, checked 2026-12-17: "13 ธ.ค. 2569 06:00 น." on the update line; "พรุ่งนี้ 14 ธ.ค.", then the date alone, on the forecast cards; "14 ธ.ค." on the trend axis.** | #7, #9; prototype |
| **OQ-19** | How is a Province's maximum temperature in the map tooltip defined: the highest hourly `temp_c` of the day at its Point? | SRS FR-14 | unnamed | Defines a value the tooltip must show; may need a glossary term. Only hourly `temp_c` is stored (#9), so `day.maxtemp_c` is not available. **Answered 2026-12-16 by #60 and #63: yes, the highest `temp_c` of all the hours the Point has that day, once every hour from 10:00 to 18:00 is there (FR-08). Without those hours the Province shows "ไม่มีข้อมูล".** | #7, #9, #60, #63 |
| **OQ-20** | Do the National Heat Index card, the forecast cards and the trend show a Risk Level or colour for the National Heat Index? The glossary defines Risk Level for a Province Heat Index only. | SRS FR-15, FR-16, FR-17 | unnamed | If yes, the glossary needs to extend Risk Level to the National Heat Index. **Answered 2026-12-13 by #14 (story 6) and #19: the national card and the forecast cards carry a Risk Level badge, and in the code each dot of the trend has the colour of its Risk Level. Still open: the glossary entry.** | glossary; #14, #19; prototype |
| **OQ-21** | In the list of the most dangerous Provinces: what order, what each entry shows besides the name, and what the section shows when no Province is at อันตราย or อันตรายมาก? | SRS FR-18 | unnamed | Content and empty state of FR-18 (App Flow). **Answered 2026-12-13 by #21 for the groups, and in the code, checked 2026-12-17, for the rest: the highest Province Heat Index first within a level; each entry shows the name and the Province Heat Index; a level without a Province says "ไม่มีจังหวัดระดับอันตราย" or "ไม่มีจังหวัดระดับอันตรายมาก"; the section says "ไม่มีข้อมูล" when no Province has data.** Replaced 2026-12-23 by the Province Ranking of #92: FR-18. | #1, #7, #21 |
| **OQ-22** | #13 says the same information as the map must be readable from the Province list, but the decided list (#1, #7) holds only Provinces at อันตรายมาก and อันตราย. Is there a full 77-Province text list or table for assistive technology, or is the map made accessible in another way? | SRS FR-26 | unnamed | Blocks meeting US-14 and WCAG 2.2 AA (NFR-21) for Provinces below อันตราย. **Answered 2026-12-13 by #14 (story 22) and #21: every Province's Risk Level must be readable from the list or from a text alternative to the map, checked through the accessibility tree. Its form is left to App Flow. The owner closes it.** | #1, #7, #13, #14, #21 |
| **OQ-23** | May the page use analytics, cookies or other visitor tracking? No source says. | SRS §5.3 | unnamed | If yes, privacy requirements (consent, PDPA) must be added. | none |
| **OQ-24** | How many visitors are expected, how often, and what peak load (for example during a heat wave) must the page handle? | SRS §2.3, §5.1 | unnamed | Could add a capacity NFR. | none |
| **OQ-25** | For part of each night the newest forecast may not cover the second day after today. What does the last forecast card show then? | SRS FR-16 | unnamed | Defines a state of the card. **Answered 2026-12-16 by #60 and #63: the card shows "ไม่มีข้อมูล" until a fetch has brought every hour of that day from 10:00 to 18:00.** Since #87 that day comes from WeatherAPI. The answer stays, and TMD's hours do not count for it. | #5, #9, #60, #63, #87 |
| **OQ-26** | What happens when some hours of a day are missing for a Point (a missing hour, or `temp_c` or `humidity` missing in an hour): is the Daily Max taken over the available hours, or does the Point have no data for that day? | SRS FR-07, FR-08 | unnamed | Defines Daily Max for incomplete forecast days. **Answered 2026-12-16 by #60 and #63 for a missing hour: the Point has no data for a day that lacks any hour from 10:00 to 18:00, and other missing hours do not matter.** Since #82, tomorrow also has a value as a Partial Day. | glossary; #9, #60, #63, #82 |
| **OQ-27** | How many nightly backups are kept, and how is a restore tested? | SRS NFR-10 | unnamed (system operator) | Completes NFR-10's measure. **Answered 2026-12-13 by #23 and the runbook: the volume keeps the newest 7 copies, and section 5 of the runbook holds the restore test, run before the first release and after each major change.** | #1, #23 |
| **OQ-28** | Which Node version, base image, language (TypeScript or JavaScript) and exact versions of SvelteKit, Svelte, adapter-node, pnpm, drizzle-orm, drizzle-kit, better-sqlite3, d3-geo, d3-scale, Kanit, lucide, Vitest, Playwright and axe-core are used, and how the Kanit font is served? Only Tailwind v4 and daisyUI 5 are given (#11). The lockfile from #15 can answer most of it. | TRD §2, §3 | unnamed (tech lead) | Fixes the versions in TRD §3; no FR changes. **Answered by the code: TypeScript on Node 24; `package.json` and `pnpm-lock.yaml` hold the versions, and `web` serves Kanit from an npm package.** | #11, #15 |
| **OQ-29** | What starts the retry attempts of a slot, and how far apart are they: more timer firings, or one `fetch` container that loops and waits? How do the slot and the attempt number reach the job? | TRD TD-08, TD-09, §7, sequence-fetch | unnamed (tech lead) | Shapes how the fetch job starts and retries (FR-02). **Answered by #64 and #67: one container makes up to 3 attempts, each 5 minutes after the one before ended, none after minute 48:00. The job works out the slot from the clock and the attempt number from `hourly_fetch_run`.** | #9, #14, #64, #67 |
| **OQ-30** | How is the number of forecast days set (FR-25): an environment variable in the Compose file, a configuration file, or another way? What is it called? | TRD §2, §7 | unnamed (tech lead) | Names the setting. **Answered by #19 and #65: the environment variable `FORECAST_DAYS`, 0 to 2 and 2 when not set. Only `web` reads it, because the fetch job always asks for today and the next two days.** | #5, #14, #19, #65 |
| **OQ-31** | From which time are the ages measured: the 24-hour expiry (FR-05, FR-12, FR-27) and the 3-hour `/health` limit (FR-24)? The scheduled slot, the time of the fetch and the end of the attempt can differ by up to an hour because of retries. | TRD TD-05, TD-06, TD-18, §6, sequence-fetch | unnamed | Sets when a forecast expires, when the warning bar shows and when `/health` answers 503. **Answered by #64, #65 and #66: a Point expires 24 hours after its last answer arrived (`point_fetch.fetched_at`); the 3 hours count from the slot of the Data Time.** | #9, #13, #64, #65, #66 |
| **OQ-32** | What starts the nightly backup (a systemd timer on the LXC running `sqlite3` in a container or on the host, or another way), at what time, and where does the `sqlite3` program come from? | TRD TD-16, §9, deployment | unnamed (system operator) | Completes the backup set-up of NFR-10. **Answered by #23: `heat-health-backup.timer` at 02:00 Asia/Bangkok runs `ops/backup.sh`, which uses the `sqlite3` program in the application image.** | #1, #23 |
| **OQ-33** | Is the map's SVG drawn on the server (the TopoJSON stays on the server and the page carries paths) or in the browser (the page downloads the TopoJSON and `d3-geo`)? NFR-01 counts the boundary file in the page weight, which suggests the second, but no source decides. | TRD TD-11, NFR-01, NFR-02, NFR-03 | unnamed (tech lead) | Decides what the page downloads; affects NFR-01 to NFR-03. **Answered in the code, checked 2026-12-17: both. The server sends the page with the paths drawn, and the browser also loads the TopoJSON and `d3-geo`, because the map component needs them to work there.** The CI limits hold with both. | #11, #13, #24 |
| **OQ-34** | Which tools do the checks no source names: the secret scan (NFR-05), the gzip budget (NFR-01), the server-render timing (NFR-02), the migration test (NFR-19)? Is CI GitHub Actions, as in as-dashboard? | TRD §5, §9, §10, §12 | unnamed (tech lead) | Names the CI tools for NFR-01, NFR-02, NFR-05 and NFR-19. **Answered in the code, checked 2026-12-17: CI is GitHub Actions. Playwright measures the page weight, the render time and accessibility (`pnpm test:gates`); vitest tests the migrations.** **Still open:** the secret scan. CI runs none. GitHub's secret scanning and push protection are on for the repository, but whether they recognise a TMD token was not checked. | #13, #24 |
| **OQ-35** | Implementation values no source sets: the SQLite `busy_timeout`, the per-request timeout to the weather provider, the field names of the `/health` JSON body, the `web` listening port, and the journal retention on the host. | TRD §3, §6, §7, §11 | unnamed (tech lead) | Implementation values; affect tests and the `/health` contract. **Answered by the code: `busy_timeout` 5 seconds; 30 seconds for a request to TMD (about 10 for WeatherAPI, #87); `/health` fields `status`, `problems`, `dataTime` and `missingProvinces`; port 3000. Still open: the journal retention on the host.** | #14, #15, #18, #61, #66 |
| **OQ-36** | Where does `cloudflared` run: as a third Compose service, as in as-dashboard, or as a service of the LXC? #14 and #23 list only `web` and `fetch` in Compose. | TRD §2, §8, architecture, deployment | unnamed (system operator) | Changes the Compose file and the deployment diagram. **Answered by #23: `cloudflared` is a service in the Compose file.** | #1, #14, #23 |
| **OQ-37** | Does the smoke test write to a database, and if so which one? | TRD §9, §12 | unnamed | Decides whether a smoke run can add data to production. **Answered by #61: `pnpm smoke:tmd` opens no database.** | #23, #61 |
| **OQ-38** | Which commits publish an image to GHCR, how images are tagged, and how the operator rolls back a deploy? | TRD §10 | unnamed (system operator) | Completes the release and rollback steps of the runbook. **Answered by #23 and #52: each commit on `main` that passes CI publishes both images with a `sha-` tag, and the operator goes back by putting the earlier tag in `.env` (runbook section 4).** | #1, #23, #52 |
| **OQ-39** | The fetch log holds numbers of Points, not of requests. Is a request count added, or does NFR-04 have another Measure? | TRD §5, §11; Backend Schema | unnamed | Changes the log or NFR-04's Measure. **Answered by #60 and #64: no count is stored; tests count the requests and their rate against a fake server.** | #9, #14, #60, #64 |
| **OQ-40** | What are the physical column details that the issues do not set: units of the time columns, types, nullability, defaults, indexes and CHECK constraints? | Backend Schema §2, §4 | unnamed (tech lead) | Fixes the physical columns. **Answered by the code (#64): `time_epoch` in Unix seconds, the other times in milliseconds, one index on the date, and a CHECK on the status. The Backend Schema §4 lists them.** | #9, #14, #64 |
| **OQ-41** | What is the primary key of the hourly values, and may a later fetch rewrite the hours a Point already has? | Backend Schema §2, §4, §5 | unnamed (tech lead) | Sets the table key and what a fetch may rewrite (FR-04). **Answered by #60 and #64: the Point and the hour are the key of `point_hour`, and a fetch replaces each hour it brings. A retry asks only for the Points the slot lacks.** | #9, #14, #60, #64 |
| **OQ-42** | What does the status of a Fetch Run hold while the attempt runs? | Backend Schema §4, §6 | unnamed (tech lead) | Decides whether the status may be NULL. **Answered by #64: `hourly_fetch_run.status` and `finished_at` are NULL until the attempt ends, and stay NULL when the process died.** | #9, #64; TD-19 |
| **OQ-43** | What exactly do `ok`, `partial` and `failed` mean for one attempt: the attempt itself, or the whole slot after it? | Backend Schema §6; TD-05 cache key; FR-24; App Flow §5.3, state-fetch-run | unnamed | Defines the values FR-06 stores and the logs show. **Answered by #60 and #64: the slot after the attempt. `ok` when it has every Point, `failed` when it has none, `partial` otherwise.** | #9, #14, #18, #60, #64 |
| **OQ-44** | Are the Points of a Fetch Run counted for the attempt or for the slot? | Backend Schema §4 | unnamed | Decides what the page can read from the log. **Answered by #64: both. `fetched_points` counts the attempt and `slot_points` the slot; the Data Time uses `slot_points`. `/health` counts Provinces with no data from the page's own values.** | #14, #18, #64, #66 |
| **OQ-45** | What does the data-time line under the title show when every forecast has expired: nothing, the time of the last fetch, or a dash? FR-21 says only that the warning bar shows. The prototype puts the last successful fetch time in the bar, but it is not a decision. | App Flow §7, FL-02 | unnamed | Copy and empty state of the update line (FR-21). **Answered 2026-12-17 by #65: the line keeps the Data Time, the latest slot with at least 67 Points, after every Point has expired. It is absent only when there never was such a slot.** | #9; prototype |
| **OQ-46** | When the trend has no points (no history yet), does the chart show a message, and in what words? | App Flow §7, FL-02 | unnamed | Empty state of the trend (FR-17). **Answered 2026-12-17 by #65: no message. Each past day without values has no point and shows a dash.** | #20, #65 |
| **OQ-47** | Selection rules on the map: what a tap on another Province does while one is pinned (the prototype moves the pin); whether a highlight from the most-dangerous list is the same as a pin and shows the details (the prototype treats it as the same selection); how a highlight clears. | App Flow §5.1, FL-01, FL-03 | unnamed | Map interaction rules of FR-14 and FR-18; affects tests. **Answered in the code, checked 2026-12-17: a mouse click on another Province moves the pin. A touch on another Province shows its details without a pin, and a second touch pins them. A choice from the list is a pin and shows the details. A pin clears when the same Province is pressed or chosen again, or with Escape (`src/lib/map-focus.ts`).** Since #97 a change of Region also drops a pin outside it (FR-14). | #7, #21; prototype |
| **OQ-48** | How does a keyboard-only user pin and unpin a Province's details (#21) if the map SVG is hidden from assistive technology: which element takes focus, and which keys act? Focusable parts inside an element hidden from assistive technology fail WCAG. | App Flow FL-05 | unnamed (tech lead) | Needed to meet WCAG 2.2 AA (NFR-21) for pin and unpin. **Answered in the code, checked 2026-12-23: the names in the Province Ranking are buttons that take focus. Enter or Space pins and unpins, and Escape clears.** The dialog of "ดูเพิ่มเติม" has such a button for each of the 77 Provinces (#94). | #13, #21 |
| **OQ-49** | What form does the text alternative for all 77 Provinces take (FR-26; OQ-22 leaves the form to App Flow)? Options: (a) a full 77-Province table, hidden on screen but read by assistive technology; (b) a visible full list or table, for example collapsed under the map; (c) accessible names on the map shapes, which needs the SVG not to be hidden. Proposal: (b), because it also helps sighted readers and is easy to check in the accessibility tree (#21). | App Flow Sitemap, FL-05 | unnamed (product owner) | Decides the form of FR-26's text alternative; affects the NFR-21 tests. **Answered in the code, checked 2026-12-17: (a), a 77-Province table hidden on screen, with the Risk Level, the Heat Index and the maximum temperature (`ProvinceMap.svelte`).** | #13, #14, #21 |
| **OQ-50** | With no unexpired forecast at all, what do the forecast cards show? FR-16's exception and OQ-25 cover only one missing day. | App Flow §7, FL-02 | unnamed | Empty state of the forecast cards (FR-16). **Answered 2026-12-17 by #65: with no unexpired Point, every card shows a dash and "ไม่มีข้อมูล".** Since #87 this holds for tomorrow's card. The day after tomorrow depends on WeatherAPI only. | #9, #19, #65, #87 |
| **OQ-51** | Does an open page update itself when a new fetch ends or when the date changes at midnight, or only when the reader reloads? A page left open overnight would label yesterday's values as today. | App Flow §7 | unnamed | Decides whether the page needs a refresh rule. A page left open can show stale dates. **Narrowed 2026-12-17, not closed:** the page has no refresh code, so it changes only when the reader reloads. Still open: whether that is enough. | none |

**Provisional IDs.** Earlier drafts used provisional IDs; every one is replaced by its final ID in all ten files and in the diagrams: OQ-PRD-1 to OQ-PRD-11 → OQ-01 to OQ-11; OQ-setup-1 → OQ-12, OQ-setup-2 → OQ-13 (setup report); OQ-TRD-1 to OQ-TRD-12 → OQ-28 to OQ-39 (TRD); OQ-SCH-1 → OQ-40, OQ-SCH-2 → OQ-41, OQ-SCH-3 → OQ-42, OQ-SCH-4 → OQ-43, OQ-SCH-5 → OQ-44 (Backend Schema); OQ-APP-1 to OQ-APP-7 → OQ-45 to OQ-51, and OQ-APP-8 → OQ-43, merged with OQ-SCH-4 because it asks the same question (App Flow).

### 6.5 Dev-cycle asks, restated as a checklist

- [x] ~~Run the live checks of #8~~ **no longer needed since #60** (OQ-14). The Free plan was checked on 2026-12-23 for #87 ([research](../research/weatherapi-free-plan.md)).
- [ ] Decide what to do about the WeatherAPI values in the vzdump snapshots (C13; ADR 0008).
- [ ] Check TMD's terms for publishing the data before the switch in production (C5; #60).
- [x] Put the exact advice wording of the mockup in the repository (OQ-07).
- [x] ~~Put the coordinate file in the repository~~ **on `main` 2026-12-13** at 471251c (OQ-13, awaiting close).
- [x] Set the colour values and write `DESIGN.md` (OQ-12).
- [x] ~~Update the glossary for OQ-15~~ **done 2026-12-14**: National Heat Index in PR #32, Trend in PR #33 (OQ-15, awaiting close).
- [ ] Update the glossary for OQ-20.
- [x] ~~Decide the forecast days~~ **answered 2026-12-16 by #60**: today and the next two days (OQ-10, awaiting close).
- [ ] Compare Phra Nakhon khet with the other khet again in March–May (#10; A3).
- [x] ~~Decide the provider plan~~ **closed 2026-12-16**: TMD, 2 forecast days, configurable (#5, #60). Since #87 the second of them comes from WeatherAPI.
- [x] ~~Decide the Heat Index source~~ **closed 2026-12-13**: computed with NWS (#6, ADR 0001).

And, at deployment:

- [ ] Set the UptimeRobot monitor to 5 minutes with the operator's email (NFR-09; OQ-06).
- [ ] Run the release checklist and record it in the GitHub Release (NFR-13).
- [ ] Confirm the nightly backup and the vzdump schedule (NFR-10; OQ-27).

### 6.6 Things this SRS deliberately does not do

- **It does not define colour values, fonts or layout.** Colour rules that are requirements are in §3.1; values are in `DESIGN.md`; layout is in App Flow.
- **It does not define the Department of Health advice text.** It comes from the mockup unchanged (S4; OQ-07).
- **It does not choose between conflicting sources.** Each conflict is an OQ (OQ-20).
- **It does not restate scope, architecture, the data model or screen flows.** Each has one owner (see `00-overview.md`).

### 6.7 Document history

| Version | Date | Change |
|---|---|---|
| 0.8 | 2026-12-23 | **New layout, count cards and Province Ranking (#92, #93).** *Rewritten:* FR-18, which replaces the lists of Provinces at อันตรายมาก and อันตราย. *Changed:* §2.2, §3.1, FR-15, FR-26, §6.2, OQ-08, OQ-21 and OQ-48. *Added with #94:* the dialog with all 77 Provinces in FR-18, FR-26, §6.2 and OQ-48. *Added with #95:* FR-28 for the chart of the Region Heat Index, §2.2 and §6.2. *Added with #96:* FR-29 for the chart of the Provinces at each level, §2.2 and §6.2. *Added with #97:* the zoom to a Region in FR-13, FR-14 and FR-18, §2.2, §6.2 and OQ-47. |
| 0.7 | 2026-12-23 | **The day after tomorrow comes from WeatherAPI (#87; ADR 0008).** *Added:* C12, C13, the WeatherAPI row of §3.3 and the part of FR-01 on that day. *Changed:* §1.1, §1.3, §2.1, P3, §2.2, §2.4, §2.5, §2.6, §3.1, CI2, FR-05, FR-06, FR-08, FR-12, FR-16, FR-23 to FR-25, FR-27, NFR-04, NFR-05, NFR-10, NFR-13, NFR-18, §6.1, §6.2, OQ-25, OQ-26, OQ-35, OQ-50 and §6.5. FR-08 and FR-16 now also describe the Partial Day of #82. |
| 0.6 | 2026-12-17 | **TMD is the only provider (#60, #61, #64, #67, #68).** *Rewritten:* FR-01 to FR-06 for the hourly TMD job, C1 to C9 for TMD's limits and A1 to A4; NFR-19, which now allows one kind of drop. *Changed:* §1.1, §1.2, §1.3, Ref-5, §2.1, P1, §2.2, §2.4, the TMD row of §3.3, §2.3, §2.5, §2.7, §3.1, FR-07, FR-12, FR-14, FR-15, FR-18, FR-19, FR-22, FR-27, NFR-04, NFR-05, NFR-10, NFR-11, NFR-14, NFR-17, NFR-18, §6.1 to §6.6. *Answered:* OQ-07, OQ-08, OQ-10 to OQ-12, OQ-14, OQ-17 to OQ-21, OQ-27 to OQ-44, OQ-47 to OQ-49 except where a row says what is still open. |
| 0.5 | 2026-12-17 | **`/health` fails after 3 hours and names each cause (#66).** *Changed:* FR-24, its row in §6.2.1, and the limit in OQ-31. |
| 0.4 | 2026-12-17 | **The page reads TMD data only (#65).** *Changed:* §2.1, the upstream of §2.4, S8 in §6.2, P3, P4, P6, C4, the weather line of §3.1, FR-12, FR-15 to FR-17, FR-21 to FR-25 and FR-27. A Point keeps its values for 24 hours after its last successful fetch, the page shows the Data Time, and `FORECAST_DAYS` above 2 is refused. |
| 0.3 | 2026-12-14 | **Merged the open questions of the whole set and filled the cross-references.** *Why:* the TRD, Backend Schema and App Flow are written. *Added:* OQ-28 to OQ-51 from their provisional IDs (two questions that ask the same thing merged into OQ-43; mapping in §6.4); US-20 in §6.2.3; a row for #1 in §6.2.3; TD-nn, SC-nn and FL-nn in §6.2.1 and §6.2.2. *Corrected:* §3.1 cited NFR-25, which does not exist, instead of NFR-23; the Issues columns of §6.2.1 and §6.2.2 now match each requirement's Source line (#14 to #24); §1.1 and §2.3 now point to PRD v0.2. **27 functional requirements, 23 non-functional requirements, 51 open questions (46 open, 5 answered and awaiting close), 0 accepted risks, 1 ADR.** |
| 0.2 | 2026-12-13 | **Folded in #14 to #24 and the Point file.** *Why:* the owner wrote the first-version spec #14 and tickets #15 to #24, and added the Point file to `main`, while v0.1 was being written. *Added:* public health staff as a user class (#14); 429 and 403 handling (#18); `/health` JSON body and 503 before any data (#15, #18); Risk Level badges on national values (#19); budget and accessibility test details (#24); restore in the runbook (#23). *Corrected:* National Heat Index leaves out Provinces with no data (#19); trend is the past 5 days (#20); list grouped by Risk Level (#21); the accessible alternative may be a text alternative (#21); A6 verified. *Answered by a source, awaiting the owner's close:* OQ-09, OQ-13, OQ-15, OQ-20, OQ-22. *Narrowed:* OQ-01, OQ-12, OQ-21, OQ-27. **27 functional requirements, 23 non-functional requirements, 27 open questions (22 open, 5 answered and awaiting close), 0 accepted risks, 1 ADR.** |
| 0.1 | 2026-12-13 | **First draft.** *Why:* the repository owner's command `complete-document heat-health-dashboard`. *Added:* user classes, constraints C1–C11, assumptions A1–A6, premises P1–P7, interfaces, FR-01 to FR-27, NFR-01 to NFR-23, traceability, the open-question register with the PRD's and the setup report's questions moved in (mapping in §6.4). *Declined:* recording any risk as accepted, because no source names a person who accepted one. **27 functional requirements, 23 non-functional requirements, 27 open questions (OQ-01 to OQ-27), 0 accepted risks, 1 ADR.** |
