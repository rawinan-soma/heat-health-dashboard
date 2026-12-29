# App Flow Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Awaiting a decision (OQ-05) |
| **Platform** | The web, with one public page rendered on the server (TRD §6) |
| **Version** | 0.10 |
| **Date** | 2026-12-29 |
| **Status** | Draft |
| **Derived from** | [PRD](prd.en.md) v0.9, [SRS](srs.en.md) v0.11, [TRD](trd.en.md) v0.11 and [Backend Schema](backend-schema.en.md) v0.7, all Draft. The repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft. The state values below were taken from the FRs and checked against Backend Schema §6 (see §5). Other sources are issues #7 (layout decision), #14 (spec), #15, #19, #21, #22, `GLOSSARY.md`, and the prototype [`prototypes/dashboard-layout/index.html`](https://github.com/rawinan-soma/heat-health-dashboard/blob/8b9f4bc4bf8ac8f7596516d88f7bc7501e09272b/prototypes/dashboard-layout/index.html) variant A, which #7 chose as the layout. The prototype decides nothing beyond what #7 records. |

> **This document owns screens, routes, user flows, state transitions and menus by role.** UI rules that are requirements, and copy that carries a decision, live in SRS §3.1. Every flow cites the US-nn and FR-nn it comes from.

SRS §6.4 is the only open-question register for the document set. This document raised OQ-45 to OQ-51, and it shares OQ-43 with the Backend Schema. OQ-05 and one part of OQ-51 are still awaiting a decision.

The colours have the same meaning in every flow diagram. Blue boxes are what a person does, and grey boxes are what the system does. Yellow diamonds are decisions, orange boxes are exception branches or open points, and green boxes are results. Every label names the FR, issue or OQ it comes from.

## 1. Usage overview

The **General public** opens one page. They see today's Risk Level of every Province on a map, check one Province, and see the national picture, which is today's National Heat Index, the forecast and the 5-day trend. They also find the hottest Provinces, and read what to do and whom to call (FL-01 to FL-05).

**Public health staff** use the same public page with no extra screens (SRS §2.3, X3). They come to explain where a Risk Level comes from, so they read the same sections as the public (FL-01, FL-02).

The **System operator** has no screen in the application. They learn about failed data fetches from UptimeRobot email and work on the host (FL-06), and they change the number of forecast days in the configuration (FL-07).

US-17 asks that every Risk Level come from the NWS Heat Index. That is a rule of the system and no user acts on it, so it has no flow. FL-01 and FL-02 show its result.

## 2. Sitemap

The application has one page (SC-01) and one machine route (SC-02). The sitemap shows the sections of SC-01 in phone order, with the large-screen layout as a note.

![Sitemap](diagrams/sitemap.png)

*The source of this diagram is [`diagrams/sitemap.drawio`](diagrams/sitemap.drawio).*

## 3. Screens and routes

| Screen ID | Screen name | Path | Purpose | User classes with access | FR | Wireframe |
|---|---|---|---|---|---|---|
| SC-01 | Dashboard | `/` | The whole dashboard is on one page. It has the warning bar, the name and data time, four level cards, the map with Province details and a choice of Region (#97), the averages card, the hottest card, the Province Ranking, the 5-day trend with the Outlook (#45), the chart of the Regions, the criteria and advice, and the footer with 1669. A button at each card and chart, the Province Ranking, the map and the data time opens its explanation (#114). Screens from 1180 px wide use the grid of #114, and those from 761 px two columns. Phones (760 px wide or less) use one column in the order of the sitemap (#22, #114) | General public, Public health staff (no login; TRD §6) | FR-12 to FR-23, FR-26, FR-28, FR-30 | Prototype variant A, [`prototypes/dashboard-layout/index.html?variant=A`](https://github.com/rawinan-soma/heat-health-dashboard/blob/8b9f4bc4bf8ac8f7596516d88f7bc7501e09272b/prototypes/dashboard-layout/index.html) on `origin/main` (it decides nothing beyond #7) |
| SC-02 | Health (a machine route without a screen) | `/health` | The route gives JSON and an HTTP status for the uptime monitor | No user class. UptimeRobot, a system actor, calls it (SRS §2.3; TRD §6) | FR-24 | None |

Province details (tooltip), pin, highlight, the dialog of all 77 Provinces and the explanation dialogs are parts of SC-01 and have no screens of their own (§5.1). Both paths come from TRD §6, and this document adds no route. Two more routes serve the Dashboard Image (#48; TRD §6). `/dashboard-image` is the page the job photographs, and `/dashboard-image.jpg` is the file behind the save button. They are not screens for the reader.

## 4. User flows

### FL-01: Check today's Risk Level on the map

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-01, US-02, US-12, US-13, US-20 · FR-12, FR-13, FR-14, FR-22 |
| **Starting point** | Any reader opens SC-01 without a login. |
| **Result on success** | The reader has seen each Province's Risk Level today and the details of the Province they chose, pinned if they wanted. |

![FL-01 flow](diagrams/flow-check-map.png)

*The source of this diagram is [`diagrams/flow-check-map.drawio`](diagrams/flow-check-map.drawio). It shows the main path, with branches for no unexpired Point (FR-22), some Provinces with no data (FR-12), the choice of a Region (FR-13, #97), details of a Province with no data (FR-14) and pin and unpin (FR-14).*

### FL-02: Read the national picture

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-03, US-04, US-05, US-11, US-20, US-22, US-24 · FR-11, FR-15, FR-16, FR-17, FR-21, FR-22, FR-25, FR-30 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader knows when the data is from, how many Provinces are at each of the four Risk Levels, today's National Heat Index and its Risk Level, the hottest Province, the forecast for the configured days, and whether the heat rose or fell over the past 5 days. |

![FL-02 flow](diagrams/flow-read-national.png)

*The source of this diagram is [`diagrams/flow-read-national.drawio`](diagrams/flow-read-national.drawio). It shows the main path, with branches for no unexpired Point (FR-15, FR-22), a forecast day with no value (FR-16) and a trend day with more than 10 Provinces missing (FR-17). At each card and chart the reader can open its explanation (FR-30, #114).*

### FL-03: Find the hottest Provinces and locate them

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-06, US-07 · FR-18 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader has seen the five hottest Provinces of today with their Risk Level and where a chosen one is on the map. "ดูเพิ่มเติม" gives the same for all 77 Provinces (#94). |

![FL-03 flow](diagrams/flow-find-dangerous.png)

*The source of this diagram is [`diagrams/flow-find-dangerous.drawio`](diagrams/flow-find-dangerous.drawio). It shows the main path, with branches for no Province with a reading (FR-18, #93) and for the dialog that "ดูเพิ่มเติม" opens (#94). A name chosen in the dialog also closes it. The close button, Escape and a press outside it close it without a change on the map (#114).*

### FL-04: Learn what to do from the advice, 1669 and the sources

| | |
|---|---|
| **User class** | General public, which includes at-risk groups and outdoor workers (SRS §2.3) |
| **References** | US-08, US-09, US-10, US-13, US-15, US-16 · FR-19, FR-20, FR-23 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader has read the Department of Health advice for each Risk Level, when to call the emergency number 1669, who made the page, where the data comes from, and the disclaimer. |

![FL-04 flow](diagrams/flow-learn-advice.png)

*The source of this diagram is [`diagrams/flow-learn-advice.drawio`](diagrams/flow-learn-advice.drawio). It shows the main path, with a branch between the table on large screens and the cards on phones (FR-19, #7). These sections have no exception conditions in their FRs.*

### FL-05: Read every Province's Risk Level without the map

| | |
|---|---|
| **User class** | General public using a screen reader or only a keyboard |
| **References** | US-14 · FR-14, FR-18, FR-26 |
| **Starting point** | The reader is on SC-01 with a screen reader or a keyboard only. |
| **Result on success** | The reader has the same Risk Level information the map shows, for all 77 Provinces, and can use every interactive part with the keyboard (#21). |

![FL-05 flow](diagrams/flow-read-without-map.png)

*The source of this diagram is [`diagrams/flow-read-without-map.drawio`](diagrams/flow-read-without-map.drawio). It shows the main path, with a branch to locate a Province from the ranking (FR-18). FR-26 has no exception conditions. Its form is a table hidden on screen (OQ-49), and the keyboard works through the buttons of the ranking and of its dialog with all 77 Provinces (OQ-48, #94), and through the buttons of the explanations (#114).*

### FL-06: Learn that the data fetch is failing

| | |
|---|---|
| **User class** | System operator (through UptimeRobot, a system actor) |
| **References** | US-18 · FR-12, FR-22, FR-24; TD-18, TD-20 |
| **Starting point** | UptimeRobot calls SC-02 every 5 minutes (NFR-09). |
| **Result on success** | When the data is unhealthy, the operator is emailed and fixes the cause before every Point has expired. |

![FL-06 flow](diagrams/flow-health-alert.png)

*The source of this diagram is [`diagrams/flow-health-alert.drawio`](diagrams/flow-health-alert.drawio). It shows the main path, with one branch for a database that cannot be read, which gives 500 (TD-20), and the four conditions of FR-24, each with the name `/health` gives it. The conditions are no unexpired Point (#15), no Data Time (#66), a Data Time older than 3 hours (#66) and more than 10 Provinces with no data. The server checks all four on every call, and the body lists each one that is true.*

### FL-07: Change the number of forecast days

| | |
|---|---|
| **User class** | System operator |
| **References** | US-19 · FR-01, FR-16, FR-25 |
| **Starting point** | The operator can change `FORECAST_DAYS` in `.env` on the host (FR-25). |
| **Result on success** | After a restart, the trend chart of SC-01 shows that many days after today, from 0 to 2. The change needs no new fetch, because the fetch job always asks for today and the next two days (FR-01). |

![FL-07 flow](diagrams/flow-set-forecast-days.png)

*The source of this diagram is [`diagrams/flow-set-forecast-days.drawio`](diagrams/flow-set-forecast-days.drawio). It shows the main path, with a branch for a value other than 0, 1 or 2. For such a value the web server does not start, and its message names `FORECAST_DAYS` (FR-25, #65).*

## 5. State transitions

Each entity that has states has one diagram. Each transition on the diagram reads "event · actor · FR-nn". The actor is a user class of SRS §2.3 where a person causes the change, and the fetch job or the web server where the system does.

The state values come from the FRs. They were checked against Backend Schema v0.6 §6 on 2026-12-23, and the stored values match. That section has not changed since.

- The status of a Fetch Run is `ok`, `partial` or `failed` (FR-06), and it describes the slot after the attempt. The attempts of the WeatherAPI job have the same states in their own table (#87). "Running" and "Never finished" are descriptive names for a row whose status is NULL. The status is NULL while the attempt runs, and it stays NULL when the job died or outlived its lease (TD-19).
- The forecast of a Point is Never fetched, Unexpired or Expired. These are descriptive names for the TMD forecast. The server derives them from `point_fetch.fetched_at` on every read, and no column stores them (FR-05, FR-12). The WeatherAPI value of the day after tomorrow also expires after 24 hours, but the next fetch job then deletes it.
- The Province details on the map are Hidden, Shown, Pinned or Highlighted. These are states of the interface only, and nothing is stored. The map's Region is a state of the interface too (#97).

The display category of a Province on the map is one of the four Risk Levels, "ปกติ" or "ไม่มีข้อมูล". The server computes it on every read (FR-10, FR-13, FR-27), so it has no transitions and no diagram. FL-01 shows how it is chosen.

### 5.1 Province details on the map

![State: Province details on the map](diagrams/state-province-details.png)

*The source of this diagram is [`diagrams/state-province-details.drawio`](diagrams/state-province-details.drawio). OQ-47 says what a tap on another Province does while one is pinned, that a choice from the list is a pin and shows the details, and how it clears. A change of the map's Region also hides the details, unless they are pinned and their Province is in the new view (FR-14, #97).*

### 5.2 Forecast of one Point

![State: forecast of one Point](diagrams/state-point-forecast.png)

*The source of this diagram is [`diagrams/state-point-forecast.drawio`](diagrams/state-point-forecast.drawio). The 24 hours count from the Point's last successful fetch (`fetched_at`), and the page may still show the value at exactly 24 hours (FR-12).*

Expiry hides the values of today and tomorrow. The hours stay in `point_hour`. Once a day is past, the trend reads it from History, whatever the age of the Point's last fetch (FR-03, FR-17).

### 5.3 Fetch Run record

![State: Fetch Run record](diagrams/state-fetch-run.png)

*The source of this diagram is [`diagrams/state-fetch-run.drawio`](diagrams/state-fetch-run.drawio). An unfinished row keeps a second attempt out for 12 minutes, and after that the slot may start its next attempt (ADR 0002).*

## 6. Menus and actions by user class

The page has no menu and no navigation, because it is one page (X3). This table lists what each class can do.

| Menu / Action | General public | Public health staff | System operator |
|---|---|---|---|
| Open SC-01 and read every section | Yes | Yes | Yes, as a member of the public |
| Point at or tap a Province for its details; pin and unpin (FR-14) | Yes | Yes | Yes |
| Zoom the map to a Region or back to the whole country (FR-13, #97) | Yes | Yes | Yes |
| Tap a name in the Province Ranking to highlight it on the map (FR-18) | Yes | Yes | Yes |
| Open the list of all 77 Provinces, close it, or choose a name in it to pin it on the map (FR-18, #94) | Yes | Yes | Yes |
| Open the explanation of a card, a chart, the Province Ranking, the map or the data time, and close it (FR-30, #114) | Yes | Yes | Yes |
| Read every Province's Risk Level without the map (FR-26) | Yes | Yes | Yes |
| Call SC-02 `/health` | No, because UptimeRobot calls it | No | No, but the operator receives its result by email (FL-06) |
| Change the number of forecast days (FR-25) | No | No | Yes, on the host and without a screen |
| Read the fetch log and the journal (FR-06) | No | No | Yes, on the host |

TRD §6 gives both routes "Auth / Role: None". Nothing on screen differs by class, and no data is limited by class.

## 7. Empty states, loading and notifications

### 7.1 No Point may be shown

This state applies when every Point's last successful fetch is more than 24 hours old, or when there was none (#15, #65). The page then looks as follows.

- The full-width warning bar shows at the top (FR-22), with the wording of OQ-17.
- Every Province is grey "ไม่มีข้อมูล" (FR-13), and the level cards, the averages card and the hottest card show a dash and "ไม่มีข้อมูล", with the level cards and the hottest card in grey (FR-15, #114).
- The Province Ranking says "ไม่มีข้อมูล" and has no "ดูเพิ่มเติม" (FR-18, #94).
- The chart of the Regions says "ไม่มีข้อมูล" for each of them (FR-28).
- Today and tomorrow have a dash on the trend chart. The day after tomorrow shows its WeatherAPI value if it still has one (FR-16, #87).
- The line under the name still shows the Data Time when there was one (FR-21; #114), and the trend still shows the History it has (FR-17).
- The advice, 1669 and the footer always show (FR-19, FR-20, FR-23).
- The page has no button to get started, because it waits for the next fetch.

### 7.2 Other states

- When some Points failed, the page has no warning bar, and a Province whose Point failed keeps its values for 24 hours. The grey "ไม่มีข้อมูล" is only for Provinces whose Point has expired or was never fetched, and for those whose day lacks any hour from 10:00 to 18:00 (FR-08, FR-12, FR-22; #65). The National Heat Index is the mean of the Provinces with data (FR-11, #19).
- When the forecast covers only a part of tomorrow, the chart shows the value of the hours it has, with a note under it such as "14 ธ.ค.: ข้อมูลถึง 11.00 น.", until a fetch covers the day to 18:00. With an hour missing in between, a Province has no value (FR-08, FR-16; #82).
- When the day after tomorrow has no WeatherAPI value, for example after midnight until the 00:00 fetch ends, the chart shows a dash for it and keeps its note, such as "15 ธ.ค.: ที่มา WeatherAPI.com". TMD's value never takes its place (FR-16; #87).
- When the trend has no history, as on the day of the first TMD fetch, the five past days are empty and only today and the forecast days have values (FR-17, #65). The chart shows no message (OQ-46).
- "ปกติ" is pale blue and "ไม่มีข้อมูล" is grey, and they never share a label (SRS §3.1; #112).
- The page arrives rendered from the server (TRD §6, TD-01), and the map is in that page too (OQ-33). No source sets a spinner, a skeleton or a maximum wait. An open page changes only on reload, and whether that is enough is awaiting a decision (OQ-51).
- The public gets no notification of any kind, and the system sends no mail (SRS §2.4). The system operator gets email from UptimeRobot when SC-02 does not answer 200 (FR-24, CI4, FL-06).

## 8. Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 0.10 | 2026-12-29 | Claude, for the repository owner | The second round of the users' feedback (#114): §3, the sitemap, FL-02, FL-03, FL-05, FL-07, §6 and §7, with their diagrams. The explanation dialogs are parts of SC-01. No screen or route changed. |
| 0.9 | 2026-12-29 | Claude, for the repository owner | The page as its users asked for it (#112): the sitemap, FL-02, FL-04, the diagrams of FL-01, FL-02 and FL-04, and §7. No screen, route or flow changed. |
| 0.8 | 2026-12-29 | Claude, for the repository owner | One writing style for the whole set, and §7 in two parts. The diagrams of FL-01, FL-03 and §5.1 now have the zoom to a Region (#97) and the dialog of all 77 Provinces (#94), and FL-02 describes a dash in words. The sitemap names the Region choice and the dialog. No screen, route or flow changed. |
| 0.7 | 2026-12-23 | Craftman for the repository owner | New layout, count cards and Province Ranking (#92, #93): §1, §3 and the sitemap, FL-03 and its diagram, FL-05, §5.1's diagram, §6 and §7. The dialog of all 77 Provinces (#94): FL-03, FL-05, §6 and §7. The chart of the Regions (#95) and the chart of the Provinces at each level (#96): §3, the sitemap and §7. The map's zoom to a Region (#97): §3, §5, §5.1 and §6. |
| 0.6 | 2026-12-23 | Craftman for the repository owner | The day after tomorrow comes from WeatherAPI (#87): FL-02 and its diagram, §5, §5.2 and §7. §7 also describes the Partial Day of tomorrow (#82). |
| 0.5 | 2026-12-17 | Craftman for the repository owner | The first provider is removed (#68). §5.2 shows the forecast of one Point in place of the forecast set, and the state diagram of a history day is gone, because a past day has no states. Every diagram shows the hourly TMD system. FL-06: a database that cannot be read gives 500 (TD-20). FL-07: `FORECAST_DAYS`. §3: the two routes of the Dashboard Image. FL-05, §5.1 and §7 give the answers of OQ-21, OQ-33 and OQ-47 to OQ-49. |
| 0.4 | 2026-12-17 | Craftman for the repository owner | FL-06: the 503 conditions of #66. The diagram is not redrawn yet. |
| 0.3 | 2026-12-17 | Craftman for the repository owner | The page reads TMD data only (#65): FL-07, §5.2 and the empty and partial states of §7. The diagrams are not redrawn yet. |
| 0.2 | 2026-12-14 | Document-writer (AI agent), for the same command | Replaced the provisional open-question IDs with OQ-43 and OQ-45 to OQ-51 of SRS §6.4 and removed the provisional list. Added public health staff to FL-03, as §6 allows, and the new PRD story US-20 to FL-01 and FL-02. Checked the state values against Backend Schema v0.2 §6; the label of the first transition in state-fetch-run now shows that the stored value is open (OQ-42). |
| 0.1 | 2026-12-14 | Document-writer (AI agent), for the repository owner's command `complete-document heat-health-dashboard` | First draft: SC-01 and SC-02, FL-01 to FL-07, four state diagrams, sitemap; seven provisional open questions and one shared with the Backend Schema. |
