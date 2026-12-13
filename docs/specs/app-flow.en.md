# App Flow Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Unknown (OQ-05) |
| **Platform** | Web: one public page, server-rendered (TRD §6) |
| **Version** | 0.1 |
| **Date** | 2026-12-14 |
| **Status** | Draft |
| **Derived from** | [PRD](prd.en.md) v0.1, [SRS](srs.en.md) v0.2 and [TRD](trd.en.md) v0.1, all Draft; the repository owner's `complete-document heat-health-dashboard` command is the go-ahead to derive from a Draft. Backend Schema v0.1 is written at the same time, so the state values below come from the FRs (see §5). Also issues #7 (layout decision), #14 (spec), #15, #19, #21, #22, `GLOSSARY.md`, and the prototype `prototypes/dashboard-layout/index.html` variant A, which #7 chose as the layout. The prototype is not a decision beyond what #7 records. |

> **This document owns screens, routes, user flows, state transitions and menus by role.** UI rules that are requirements, and copy that carries a decision, live in SRS §3.1. Every flow cites the US-nn and FR-nn it comes from.

**Open questions.** SRS §6.4 is the only open-question register. Questions this document raises carry provisional IDs `OQ-APP-n` (listed at the end); the final document set moves them into SRS §6.4.

**How to read the diagrams.** In every flow diagram, blue boxes are what a person does, grey boxes are what the system does, yellow diamonds are decisions, orange boxes are exception branches or open points, and green boxes are results. Every label names the FR, issue or OQ it comes from.

## 1. Usage overview

The **General public** opens one page to see today's Risk Level of every Province on a map, to check one Province, to see the national picture (today's National Heat Index, the forecast and the 5-day trend), to find the most dangerous Provinces, and to read what to do and whom to call (FL-01 to FL-05). **Public health staff** use the same public page with no extra screens (SRS §2.3, X3); they come to explain where a Risk Level comes from, so they read the same sections as the public (FL-01, FL-02). The **System operator** has no screen in the application: they learn about failed data fetches from UptimeRobot email and work on the host (FL-06), and they change the number of forecast days in the configuration (FL-07). Making every Risk Level come from the NWS Heat Index (US-17) is a system rule, not a user action, so it has no flow; its result is what FL-01 and FL-02 show.

## 2. Sitemap

The application has one page (SC-01) and one machine route (SC-02). The sitemap shows the sections of SC-01 in phone order, with the large-screen layout as a note.

![Sitemap](diagrams/sitemap.png)

*Source: [`diagrams/sitemap.drawio`](diagrams/sitemap.drawio).*

## 3. Screens and routes

| Screen ID | Screen name | Path | Purpose | User classes with access | FR | Wireframe |
|---|---|---|---|---|---|---|
| SC-01 | Dashboard | `/` | The whole dashboard on one page: warning bar, title and data time, national cards, map with Province details, forecast cards, most dangerous Provinces, 5-day trend, criteria and advice, footer with 1669. Large screens: the 4-column grid of #7. Phones (760 px wide or less): one column in the order of the sitemap (#7, #22) | General public, Public health staff (no login; TRD §6) | FR-12 to FR-23, FR-26 | Prototype variant A: `prototypes/dashboard-layout/index.html?variant=A` on `origin/main` (not a decision beyond #7) |
| SC-02 | Health (machine route, not a screen) | `/health` | JSON and HTTP status for the uptime monitor | None: called by UptimeRobot, a system actor (SRS §2.3; TRD §6) | FR-24 | None |

Province details (tooltip), pin and highlight are parts of SC-01, not screens of their own (§5.1). Both paths come from TRD §6; this document adds no route.

## 4. User flows

### FL-01: Check today's Risk Level on the map

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-01, US-02, US-12, US-13 · FR-12, FR-13, FR-14, FR-22 |
| **Starting point** | Any reader opens SC-01. No login. |
| **Result on success** | The reader has seen each Province's Risk Level today and the details of the Province they chose, pinned if they wanted. |

![FL-01 flow](diagrams/flow-check-map.png)

*Source: [`diagrams/flow-check-map.drawio`](diagrams/flow-check-map.drawio). Main path, plus branches for no current set (FR-22), a partial set (FR-12), a Province with no data (FR-14) and pin and unpin (FR-14).*

### FL-02: Read the national picture

| | |
|---|---|
| **User class** | General public; Public health staff |
| **References** | US-03, US-04, US-05, US-11 · FR-11, FR-15, FR-16, FR-17, FR-21, FR-22, FR-25 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader knows when the data is from, today's National Heat Index and its Risk Level, the forecast for the configured days, and whether the heat rose or fell over the past 5 days. |

![FL-02 flow](diagrams/flow-read-national.png)

*Source: [`diagrams/flow-read-national.drawio`](diagrams/flow-read-national.drawio). Main path, plus branches for no current set (FR-15, FR-22), a forecast day missing from the current set (FR-16, OQ-25) and a trend day without history (FR-17).*

### FL-03: Find the most dangerous Provinces and locate them

| | |
|---|---|
| **User class** | General public |
| **References** | US-06, US-07 · FR-18 |
| **Starting point** | The reader is on SC-01. |
| **Result on success** | The reader has seen which Provinces are at อันตรายมาก and อันตราย today and where a chosen one is on the map. |

![FL-03 flow](diagrams/flow-find-dangerous.png)

*Source: [`diagrams/flow-find-dangerous.drawio`](diagrams/flow-find-dangerous.drawio). Main path, plus branches for no Province at either Risk Level (FR-18, OQ-21) and one empty Risk Level group (#21).*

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

*Source: [`diagrams/flow-read-without-map.drawio`](diagrams/flow-read-without-map.drawio). Main path, plus the branch to locate a Province from the list (FR-18). FR-26 has no exception conditions; its form is open (OQ-APP-5) and so is the keyboard operation of the map (OQ-APP-4).*

### FL-06: Learn that the data fetch is failing

| | |
|---|---|
| **User class** | System operator (through UptimeRobot, a system actor) |
| **References** | US-18 · FR-12, FR-22, FR-24; TD-18, TD-20 |
| **Starting point** | UptimeRobot calls SC-02 every 5 minutes (NFR-09). |
| **Result on success** | When the data is unhealthy, the operator is emailed and fixes the cause before the page runs out of current data. |

![FL-06 flow](diagrams/flow-health-alert.png)

*Source: [`diagrams/flow-health-alert.drawio`](diagrams/flow-health-alert.drawio). Main path, plus one branch for each 503 condition of FR-24 and TRD §6: database not readable (TD-20, proposed), no forecast set (#15), latest set older than 13 hours, more than 10 Provinces with no data.*

### FL-07: Change the number of forecast days

| | |
|---|---|
| **User class** | System operator |
| **References** | US-19 · FR-01, FR-16, FR-25 |
| **Starting point** | The operator can change the application's configuration on the host (FR-25). How the setting is stored and named: OQ-TRD-3. |
| **Result on success** | The next slot fetches the new number of days and SC-01 shows one forecast card per day. |

![FL-07 flow](diagrams/flow-set-forecast-days.png)

*Source: [`diagrams/flow-set-forecast-days.drawio`](diagrams/flow-set-forecast-days.drawio). Main path, plus the branch for a number above what the plan allows (FR-25, OQ-14).*

## 5. State transitions

One diagram per entity that has states. Each transition on the diagram reads "event · actor · FR-nn". The actor is a user class of SRS §2.3 where a person causes the change, or the fetch job or the web server where the system does.

**State values.** Backend Schema v0.1 is written at the same time as this document, so the state values come from the FRs, as the template allows, and must be checked against Backend Schema §6:

- Fetch run status: `ok`, `partial`, `failed` (FR-06). "Started" is not a stored value: TD-19 (proposed) stores a started attempt as `failed` with no end time until it ends.
- Forecast set: Being fetched, Current, Superseded, Expired, No set stored. These are descriptive names; FR-12 derives them from the slot and the age of the data, not from a stored column.
- History day of a Point: Incomplete, Complete, Missed. Descriptive names; FR-03 derives them from the number of stored hours.
- Province details on the map: Hidden, Shown, Pinned, Highlighted. Interface state only; nothing is stored.

The display category of a Province on the map (one of the four Risk Levels, "ปกติ" or "ไม่มีข้อมูล") is computed on every read (FR-10, FR-13, FR-27), not a state with transitions, so it has no diagram. FL-01 shows how it is chosen.

### 5.1 Province details on the map

![State: Province details on the map](diagrams/state-province-details.png)

*Source: [`diagrams/state-province-details.drawio`](diagrams/state-province-details.drawio). Which state follows a tap on another Province while one is pinned, whether a highlight from the list also shows the details, and how a highlight clears are open (OQ-APP-3).*

### 5.2 Forecast set of one scheduled slot

![State: forecast set](diagrams/state-forecast-set.png)

*Source: [`diagrams/state-forecast-set.drawio`](diagrams/state-forecast-set.drawio). From which time the 24 hours are measured: OQ-TRD-4.*

### 5.3 Fetch run record

![State: fetch run record](diagrams/state-fetch-run.png)

*Source: [`diagrams/state-fetch-run.drawio`](diagrams/state-fetch-run.drawio). Whether failed history requests count toward `partial` is not stated (OQ-APP-8).*

### 5.4 One Point's history for one day

![State: history day](diagrams/state-history-day.png)

*Source: [`diagrams/state-history-day.drawio`](diagrams/state-history-day.drawio).*

## 6. Menus and actions by user class

The page has no menu and no navigation (one page; X3). This table lists what each class can do.

| Menu / Action | General public | Public health staff | System operator |
|---|---|---|---|
| Open SC-01 and read every section | Yes | Yes | Yes, as a member of the public |
| Point at or tap a Province for its details; pin and unpin (FR-14) | Yes | Yes | Yes |
| Tap a name in the most-dangerous list to highlight it on the map (FR-18) | Yes | Yes | Yes |
| Read every Province's Risk Level without the map (FR-26) | Yes | Yes | Yes |
| Call SC-02 `/health` | Not a user action (UptimeRobot) | Not a user action | Not a user action; receives its result by email (FL-06) |
| Change the number of forecast days (FR-25) | No | No | Yes, on the host, not on screen |
| Read the fetch log and the journal (FR-06) | No | No | Yes, on the host |

TRD §6 gives both routes "Auth / Role: None". Nothing on screen differs by class, and no data is limited by class.

## 7. Empty states, loading and notifications

- **Empty state, no current set** (no forecast set under 24 hours old, including before the first fetch, #15): the full-width warning bar shows at the top (FR-22; wording: OQ-17); every Province is grey "ไม่มีข้อมูล" (FR-13); the national cards show no value (FR-15); the most-dangerous list has no Province (its text: OQ-21); what the forecast cards show is open (OQ-APP-6) and so is what the data-time line shows (OQ-APP-1). The trend still shows the history it has (FR-17). The advice, 1669 and the footer always show (FR-19, FR-20, FR-23). There is no button to get started: the page waits for the next fetch.
- **Partial set:** no warning bar; only the missing Provinces are grey "ไม่มีข้อมูล" (FR-12, FR-22); the National Heat Index is the mean of the Provinces with data (FR-11, #19). Bangkok with some khet missing: OQ-16.
- **One forecast day missing** (every night from 00:00 to the 06:00 run): what the last forecast card shows is open (OQ-25).
- **Trend with no history** (the first days after launch): the chart has no points (FR-17); whether it shows a message is open (OQ-APP-2).
- **"ปกติ" versus "ไม่มีข้อมูล":** both grey, never the same label (SRS §3.1).
- **Loading:** the page arrives rendered from the server (TRD §6, TD-01); no source sets a spinner, skeleton or maximum wait. If the map is drawn in the browser (OQ-TRD-6), the map area renders after its script loads. Whether an open page refreshes its data at a new fetch slot or at midnight, or only on reload, is open (OQ-APP-7).
- **Notifications:** the public gets no notification of any kind; the system sends no mail (SRS §2.4). The system operator gets email from UptimeRobot when SC-02 answers 503 (FR-24, CI4, FL-06).

## 8. Change history

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-12-14 | Document-writer (AI agent), for the repository owner's command `complete-document heat-health-dashboard` | First draft: SC-01 and SC-02, FL-01 to FL-07, four state diagrams, sitemap; provisional OQ-APP-1 to OQ-APP-8. |

## Open questions raised by this document

Provisional IDs. SRS §6.4 is the only open-question register; the final worker moves these there and replaces each `OQ-APP-n` above (and in the diagrams) with its final `OQ-nn`.

| ID | Question | Where it affects this document | Owner |
|---|---|---|---|
| OQ-APP-1 | What does the data-time line under the title show when there is no current set: nothing, the time of the last set that expired, or a dash? FR-21 says only that the warning bar shows. The prototype puts the last successful fetch time in the bar, but it is not a decision. | §7, FL-02 | unnamed |
| OQ-APP-2 | When the trend has no points (no history yet), does the chart show a message, and in what words? | §7, FL-02 | unnamed |
| OQ-APP-3 | Selection rules on the map: what a tap on another Province does while one is pinned (the prototype moves the pin); whether a highlight from the most-dangerous list is the same as a pin and shows the details (the prototype treats it as the same selection); how a highlight clears. | §5.1, FL-01, FL-03 | unnamed |
| OQ-APP-4 | How does a keyboard-only user pin and unpin a Province's details (#21) if the map SVG is hidden from assistive technology: which element takes focus, and which keys act? Focusable parts inside an element hidden from assistive technology fail WCAG. | FL-05 | unnamed (tech lead) |
| OQ-APP-5 | What form does the text alternative for all 77 Provinces take (FR-26; OQ-22 leaves the form to App Flow)? Options: (a) a full 77-Province table, hidden on screen but read by assistive technology; (b) a visible full list or table, for example collapsed under the map; (c) accessible names on the map shapes, which needs the SVG not to be hidden. Proposal: (b), because it also helps sighted readers and is easy to check in the accessibility tree (#21). | Sitemap, FL-05 | unnamed (product owner) |
| OQ-APP-6 | With no current set, what do the forecast cards show? FR-16's exception and OQ-25 cover one day missing from a current set, not the case with no set. | §7, FL-02 | unnamed |
| OQ-APP-7 | Does an open page update itself when a new fetch run is stored or when the date changes at midnight, or only when the reader reloads? A page left open overnight would label yesterday's values as today. | §7 | unnamed |
| OQ-APP-8 | Which outcome makes a fetch run `ok`, `partial` or `failed`: forecast Points only, or forecast and history? FR-06 lists the values and FR-01 says a set with failed Points is partial, but nothing says how failed history requests count. | §5.3 | unnamed (tech lead) |
