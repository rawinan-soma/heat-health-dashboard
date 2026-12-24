# App Flow Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Unknown (OQ-05) |
| **Platform** | Web: one public page, server-rendered (TRD §6) |
| **Version** | 0.7 |
| **Date** | 2026-12-23 |
| **Status** | Draft |
| **Derived from** | [PRD](prd.en.md) v0.6, [SRS](srs.en.md) v0.8, [TRD](trd.en.md) v0.8 and [Backend Schema](backend-schema.en.md) v0.6, all Draft; the repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft. The state values below were taken from the FRs and checked against Backend Schema §6 (see §5). Also issues #7 (layout decision), #14 (spec), #15, #19, #21, #22, `GLOSSARY.md`, and the prototype `prototypes/dashboard-layout/index.html` variant A, which #7 chose as the layout. The prototype is not a decision beyond what #7 records. |

> **This document owns screens, routes, user flows, state transitions and menus by role.** UI rules that are requirements, and copy that carries a decision, live in SRS §3.1. Every flow cites the US-nn and FR-nn it comes from.

**Open questions.** SRS §6.4 is the only open-question register. OQ-45 to OQ-51 were raised by this document, and it shares OQ-43 with the Backend Schema.

**How to read the diagrams.** In every flow diagram, blue boxes are what a person does, grey boxes are what the system does, yellow diamonds are decisions, orange boxes are exception branches or open points, and green boxes are results. Every label names the FR, issue or OQ it comes from.

## 1. Usage overview

The **General public** opens one page to see today's Risk Level of every Province on a map, to check one Province, to see the national picture (today's National Heat Index, the forecast and the 5-day trend), to find the hottest Provinces, and to read what to do and whom to call (FL-01 to FL-05). **Public health staff** use the same public page with no extra screens (SRS §2.3, X3); they come to explain where a Risk Level comes from, so they read the same sections as the public (FL-01, FL-02). The **System operator** has no screen in the application: they learn about failed data fetches from UptimeRobot email and work on the host (FL-06), and they change the number of forecast days in the configuration (FL-07). Making every Risk Level come from the NWS Heat Index (US-17) is a system rule, not a user action, so it has no flow; its result is what FL-01 and FL-02 show.

## 2. Sitemap

The application has one page (SC-01) and one machine route (SC-02). The sitemap shows the sections of SC-01 in phone order, with the large-screen layout as a note.

![Sitemap](diagrams/sitemap.png)

*Source: [`diagrams/sitemap.drawio`](diagrams/sitemap.drawio).*

## 3. Screens and routes

| Screen ID | Screen name | Path | Purpose | User classes with access | FR | Wireframe |
|---|---|---|---|---|---|---|
| SC-01 | Dashboard | `/` | The whole dashboard on one page: warning bar, title and data time, four national cards, map with Province details and a choice of Region (#97), Province Ranking, forecast cards, 5-day trend, chart of the Regions, chart of the Provinces at each level, criteria and advice, footer with 1669. Large screens: the grid of #92. Phones (760 px wide or less): one column in the order of the sitemap (#22, #92) | General public, Public health staff (no login; TRD §6) | FR-12 to FR-23, FR-26, FR-28, FR-29 | Prototype variant A: `prototypes/dashboard-layout/index.html?variant=A` on `origin/main` (not a decision beyond #7) |
| SC-02 | Health (machine route, not a screen) | `/health` | JSON and HTTP status for the uptime monitor | None: called by UptimeRobot, a system actor (SRS §2.3; TRD §6) | FR-24 | None |

Province details (tooltip), pin and highlight are parts of SC-01, not screens of their own (§5.1). Both paths come from TRD §6; this document adds no route. Two more routes serve the Dashboard Image (#48; TRD §6): `/dashboard-image`, the page the job photographs, and `/dashboard-image.jpg`, the file behind the header button. They are not screens for the reader.

## 4. User flows

### FL-01: Check today's Risk Level on the map

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-01, US-02, US-12, US-13, US-20 · FR-12, FR-13, FR-14, FR-22 |
| **Starting point** | Any reader opens SC-01. No login. |
| **Result on success** | The reader has seen each Province's Risk Level today and the details of the Province they chose, pinned if they wanted. |

![FL-01 flow](diagrams/flow-check-map.png)

*Source: [`diagrams/flow-check-map.drawio`](diagrams/flow-check-map.drawio). Main path, plus branches for no unexpired Point (FR-22), some Provinces with no data (FR-12), details of a Province with no data (FR-14) and pin and unpin (FR-14).*

### FL-02: Read the national picture

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-03, US-04, US-05, US-11, US-20 · FR-11, FR-15, FR-16, FR-17, FR-21, FR-22, FR-25 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader knows when the data is from, today's National Heat Index and its Risk Level, the forecast for the configured days, and whether the heat rose or fell over the past 5 days. |

![FL-02 flow](diagrams/flow-read-national.png)

*Source: [`diagrams/flow-read-national.drawio`](diagrams/flow-read-national.drawio). Main path, plus branches for no unexpired Point (FR-15, FR-22), a forecast day with no value (FR-16) and a trend day with more than 10 Provinces missing (FR-17).*

### FL-03: Find the hottest Provinces and locate them

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-06, US-07 · FR-18 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader has seen the ten hottest Provinces of today with their Risk Level and where a chosen one is on the map. "ดูเพิ่มเติม" gives the same for all 77 Provinces (#94). |

![FL-03 flow](diagrams/flow-find-dangerous.png)

*Source: [`diagrams/flow-find-dangerous.drawio`](diagrams/flow-find-dangerous.drawio). Main path, plus the branch for no Province with a reading (FR-18, #93). The dialog that "ดูเพิ่มเติม" opens is not drawn (#94): a name chosen there also closes it, and the close button or Escape closes it without a change on the map.*

### FL-04: Learn what to do: advice, 1669 and sources

| | |
|---|---|
| **User class** | General public (including at-risk groups and outdoor workers, SRS §2.3) |
| **References** | US-08, US-09, US-10, US-13, US-15, US-16 · FR-19, FR-20, FR-23 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader has read the Department of Health advice for each Risk Level, the emergency number 1669, who made the page, where the data comes from, and the disclaimer. |

![FL-04 flow](diagrams/flow-learn-advice.png)

*Source: [`diagrams/flow-learn-advice.drawio`](diagrams/flow-learn-advice.drawio). Main path, plus the branch between the table on large screens and the cards on phones (FR-19, #7). These sections have no exception conditions in their FRs.*

### FL-05: Read every Province's Risk Level without the map

| | |
|---|---|
| **User class** | General public using a screen reader or only a keyboard |
| **References** | US-14 · FR-14, FR-18, FR-26 |
| **Starting point** | The reader is on SC-01 with a screen reader or a keyboard only. |
| **Result on success** | The reader has the same Risk Level information the map shows, for all 77 Provinces, and can use every interactive part with the keyboard (#21). |

![FL-05 flow](diagrams/flow-read-without-map.png)

*Source: [`diagrams/flow-read-without-map.drawio`](diagrams/flow-read-without-map.drawio). Main path, plus the branch to locate a Province from the ranking (FR-18). FR-26 has no exception conditions; its form is a table hidden on screen (OQ-49), and the keyboard works through the buttons of the ranking and of its dialog with all 77 Provinces (OQ-48, #94).*

### FL-06: Learn that the data fetch is failing

| | |
|---|---|
| **User class** | System operator (through UptimeRobot, a system actor) |
| **References** | US-18 · FR-12, FR-22, FR-24; TD-18, TD-20 |
| **Starting point** | UptimeRobot calls SC-02 every 5 minutes (NFR-09). |
| **Result on success** | When the data is unhealthy, the operator is emailed and fixes the cause before every Point has expired. |

![FL-06 flow](diagrams/flow-health-alert.png)

*Source: [`diagrams/flow-health-alert.drawio`](diagrams/flow-health-alert.drawio). Main path, plus one branch for a database that cannot be read, which gives 500 (TD-20), and the four conditions of FR-24, each with the name `/health` gives it: no unexpired Point (#15), no Data Time (#66), Data Time older than 3 hours (#66), more than 10 Provinces with no data. All four are checked on every call, and the body lists each one that is true.*

### FL-07: Change the number of forecast days

| | |
|---|---|
| **User class** | System operator |
| **References** | US-19 · FR-01, FR-16, FR-25 |
| **Starting point** | The operator can change `FORECAST_DAYS` in `.env` on the host (FR-25). |
| **Result on success** | After a restart, SC-01 shows one forecast card per day, 0 to 2. No new fetch is needed: the fetch job always asks for today and the next two days (FR-01). |

![FL-07 flow](diagrams/flow-set-forecast-days.png)

*Source: [`diagrams/flow-set-forecast-days.drawio`](diagrams/flow-set-forecast-days.drawio). Main path, plus the branch for a value other than 0, 1 or 2: the web server does not start, and its message names `FORECAST_DAYS` (FR-25, #65).*

## 5. State transitions

One diagram per entity that has states. Each transition on the diagram reads "event · actor · FR-nn". The actor is a user class of SRS §2.3 where a person causes the change, or the fetch job or the web server where the system does.

**State values.** The state values come from the FRs and were checked against Backend Schema v0.6 §6 on 2026-12-23; the stored values match:

- Fetch Run status: `ok`, `partial`, `failed` (FR-06). The attempts of the WeatherAPI job have the same states in their own table (#87). It describes the slot after the attempt. "Running" and "Never finished" are descriptive names for a row whose status is NULL: while the attempt runs, and for good when the job died or outlived its lease (TD-19).
- Forecast of a Point: Never fetched, Unexpired, Expired. This is the TMD forecast. The WeatherAPI value of the day after tomorrow also expires after 24 hours, but the next fetch job then deletes it. Descriptive names, derived from `point_fetch.fetched_at` on every read, not from a stored column (FR-05, FR-12).
- Province details on the map: Hidden, Shown, Pinned, Highlighted. Interface state only; nothing is stored. The map's Region is interface state too (#97).

The display category of a Province on the map (one of the four Risk Levels, "ปกติ" or "ไม่มีข้อมูล") is computed on every read (FR-10, FR-13, FR-27), not a state with transitions, so it has no diagram. FL-01 shows how it is chosen.

### 5.1 Province details on the map

![State: Province details on the map](diagrams/state-province-details.png)

*Source: [`diagrams/state-province-details.drawio`](diagrams/state-province-details.drawio). OQ-47 says what a tap on another Province does while one is pinned, that a choice from the list is a pin and shows the details, and how it clears. Not drawn: a change of the map's Region also hides the details, unless they are pinned and their Province is in the new view (FR-14, #97).*

### 5.2 Forecast of one Point

![State: forecast of one Point](diagrams/state-point-forecast.png)

*Source: [`diagrams/state-point-forecast.drawio`](diagrams/state-point-forecast.drawio). The 24 hours count from the Point's last successful fetch (`fetched_at`), and the page may still show the value at exactly 24 hours (FR-12).*

Expiry hides the values of today and tomorrow. The hours stay in `point_hour`. Once a day is past, the trend reads it from History, whatever the age of the Point's last fetch (FR-03, FR-17).

### 5.3 Fetch Run record

![State: Fetch Run record](diagrams/state-fetch-run.png)

*Source: [`diagrams/state-fetch-run.drawio`](diagrams/state-fetch-run.drawio). An unfinished row keeps a second attempt out for 12 minutes; after that the slot may start its next attempt (ADR 0002).*

## 6. Menus and actions by user class

The page has no menu and no navigation (one page; X3). This table lists what each class can do.

| Menu / Action | General public | Public health staff | System operator |
|---|---|---|---|
| Open SC-01 and read every section | Yes | Yes | Yes, as a member of the public |
| Point at or tap a Province for its details; pin and unpin (FR-14) | Yes | Yes | Yes |
| Zoom the map to a Region or back to the whole country (FR-13, #97) | Yes | Yes | Yes |
| Tap a name in the Province Ranking to highlight it on the map (FR-18) | Yes | Yes | Yes |
| Open the list of all 77 Provinces, close it, or choose a name in it to pin it on the map (FR-18, #94) | Yes | Yes | Yes |
| Read every Province's Risk Level without the map (FR-26) | Yes | Yes | Yes |
| Call SC-02 `/health` | Not a user action (UptimeRobot) | Not a user action | Not a user action; receives its result by email (FL-06) |
| Change the number of forecast days (FR-25) | No | No | Yes, on the host, not on screen |
| Read the fetch log and the journal (FR-06) | No | No | Yes, on the host |

TRD §6 gives both routes "Auth / Role: None". Nothing on screen differs by class, and no data is limited by class.

## 7. Empty states, loading and notifications

- **Empty state, no Point may be shown** (every Point's last successful fetch is more than 24 hours old, or there was none, #15, #65): the full-width warning bar shows at the top (FR-22; wording: OQ-17); every Province is grey "ไม่มีข้อมูล" (FR-13); the four national cards show "—" (FR-15); the Province Ranking says "ไม่มีข้อมูล" and has no "ดูเพิ่มเติม" (FR-18, #94); the chart of the Regions says "ไม่มีข้อมูล" for each of them (FR-28), and the chart of the Provinces at each level says it once (FR-29); tomorrow's forecast card shows "—" and "ไม่มีข้อมูล", and the card of the day after tomorrow shows its WeatherAPI value if it still has one (FR-16, #87); the "ข้อมูลล่าสุด" line still shows the Data Time when there was one (FR-21). The trend still shows the History it has (FR-17). The advice, 1669 and the footer always show (FR-19, FR-20, FR-23). There is no button to get started: the page waits for the next fetch.
- **Some Points failed:** no warning bar; a Province whose Point failed keeps its values for 24 hours. Only Provinces whose Point has expired or was never fetched, and those whose day lacks any hour from 10:00 to 18:00 (FR-08), are grey "ไม่มีข้อมูล" (FR-12, FR-22; #65); the National Heat Index is the mean of the Provinces with data (FR-11, #19).
- **Tomorrow covered only in part:** its card shows the value of the hours it has, its Risk Level and `ข้อมูลถึง HH:00 น.` until a fetch covers the day to 18:00. With an hour missing in between, a Province has no value (FR-08, FR-16; #82).
- **The day after tomorrow without a WeatherAPI value** (for example after midnight, until the 00:00 fetch ends): its card shows "—", "ไม่มีข้อมูล" and `ที่มา: WeatherAPI.com`. TMD's value never takes its place (FR-16; #87).
- **Trend with no history** (the day of the first TMD fetch): the five past days are empty and only today and the forecast days have values (FR-17, #65); it shows no message (OQ-46).
- **"ปกติ" versus "ไม่มีข้อมูล":** both grey, never the same label (SRS §3.1).
- **Loading:** the page arrives rendered from the server (TRD §6, TD-01); no source sets a spinner, skeleton or maximum wait. The map is in that page too (OQ-33). An open page changes only on reload; whether that is enough is open (OQ-51).
- **Notifications:** the public gets no notification of any kind; the system sends no mail (SRS §2.4). The system operator gets email from UptimeRobot when SC-02 does not answer 200 (FR-24, CI4, FL-06).

## 8. Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 0.7 | 2026-12-23 | Craftman for the repository owner | New layout, count cards and Province Ranking (#92, #93): §1, §3 and the sitemap, FL-03 and its diagram, FL-05, §5.1's diagram, §6 and §7. The dialog of all 77 Provinces (#94): FL-03, FL-05, §6 and §7. The chart of the Regions (#95) and the chart of the Provinces at each level (#96): §3, the sitemap and §7. The map's zoom to a Region (#97): §3, §5, §5.1 and §6. |
| 0.6 | 2026-12-23 | Craftman for the repository owner | The day after tomorrow comes from WeatherAPI (#87): FL-02 and its diagram, §5, §5.2 and §7. §7 also describes the Partial Day of tomorrow (#82). |
| 0.5 | 2026-12-17 | Craftman for the repository owner | The first provider is removed (#68). §5.2 shows the forecast of one Point in place of the forecast set, and the state diagram of a history day is gone, because a past day has no states. Every diagram shows the hourly TMD system. FL-06: a database that cannot be read gives 500 (TD-20). FL-07: `FORECAST_DAYS`. §3: the two routes of the Dashboard Image. FL-05, §5.1 and §7 give the answers of OQ-21, OQ-33 and OQ-47 to OQ-49. |
| 0.4 | 2026-12-17 | Craftman for the repository owner | FL-06: the 503 conditions of #66. The diagram is not redrawn yet. |
| 0.3 | 2026-12-17 | Craftman for the repository owner | The page reads TMD data only (#65): FL-07, §5.2 and the empty and partial states of §7. The diagrams are not redrawn yet. |
| 0.2 | 2026-12-14 | Document-writer (AI agent), for the same command | Replaced the provisional open-question IDs with OQ-43 and OQ-45 to OQ-51 of SRS §6.4 and removed the provisional list. Added public health staff to FL-03, as §6 allows, and the new PRD story US-20 to FL-01 and FL-02. Checked the state values against Backend Schema v0.2 §6; the label of the first transition in state-fetch-run now shows that the stored value is open (OQ-42). |
| 0.1 | 2026-12-14 | Document-writer (AI agent), for the repository owner's command `complete-document heat-health-dashboard` | First draft: SC-01 and SC-02, FL-01 to FL-07, four state diagrams, sitemap; seven provisional open questions and one shared with the Backend Schema. |
