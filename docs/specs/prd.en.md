# Product Requirements Document: Heat Health Dashboard

| | |
|---|---|
| **Document owner** | Awaiting a decision (OQ-05). The repository owner is `rawinan-soma` |
| **Version** | 0.9 |
| **Date** | 2026-12-29 |
| **Status** | Draft |
| **Documents derived from this one** | [SRS](srs.en.md) v0.11 (Draft) |

> **This document says what the project builds, for whom, why, and how far the scope goes.** The testable requirements (FR, NFR), constraints, assumptions, risks and open questions are in the SRS, and this document does not restate them.

This PRD is the first document of the set, so it is derived from no other document. It is written from the repository `rawinan-soma/heat-health-dashboard` at `main` (61116f8), which holds `GLOSSARY.md`, ADR 0001 (`docs/adr/0001-compute-heat-index-with-nws.md`), the research notes in `docs/research/` and the prototype in [`prototypes/dashboard-layout/`](https://github.com/rawinan-soma/heat-health-dashboard/tree/8b9f4bc4bf8ac8f7596516d88f7bc7501e09272b/prototypes/dashboard-layout), and from GitHub issues #1 to #13. Version 0.2 adds the owner's first-version spec #14 and its tickets #15 to #24 (all open on 2026-12-14) and the Point file `data/thai_mueang_and_bkk_khet_coordinates.csv` on `main` at 471251c. Issue numbers in this document (for example #7) refer to issues of this repository.

SRS §6.4 is the only open-question register for the document set, and this PRD cites each OQ-nn where it affects the PRD. A cell that says "Awaiting a decision" has no answer in any source yet.

## 1. Summary

The Heat Health Dashboard is a public, Thai-language web page that shows the heat-related health Risk Level of every Province in Thailand each day, using the Department of Health (กรมอนามัย) criteria. It serves the general public, and public health staff use the same page (#14).

The page shows today's Risk Level on a map, and the National Heat Index for today and the next 2 days with the 5-day trend. It shows how many Provinces are at each of the four Risk Levels, the hottest Province, the five hottest Provinces and the mean of each Region. Dialogs explain where every number comes from. The page also has the Department of Health advice for each Risk Level and the emergency number 1669.

#14 states the problem that the page solves (§2 item 1). No source yet states evidence for the problem or success metrics, so both are awaiting a decision (OQ-01, OQ-02).

## 2. Problem and background

1. **The public and public health staff have no single place to see each Province's heat-health Risk Level by the Department of Health criteria.** During hot weather they have nowhere to see, at a glance, which Risk Level each Province is at today. Common numbers, such as the apparent temperature in a weather app, use a formula that differs from the one the Department of Health uses, so they do not match the advice. No source sums up the dangerous Provinces together with the advice on one page (#14, Problem Statement). No source gives data on the size of the problem (OQ-01). `GLOSSARY.md` states the product's purpose: "A public Thai-language dashboard that warns about heat-related health risk per province, using the Department of Health (กรมอนามัย) heat index criteria".
2. **The weather provider's own heat index cannot be matched to the Department of Health criteria.** The Department of Health criteria rest on Heat Index values from the Thai Meteorological Department (กรมอุตุนิยมวิทยา), which uses the NOAA/NWS formula (#3, ADR 0001). The provider of the first version returned its own hourly heat index, but its documentation did not say which formula it used (#3). If it was the simple Steadman formula, the Risk Level would change at 116 of 143 test points (#3). Against 65 real hours for Phitsanulok, the provider's value differed from the NWS value by 0.54 °C on average and by up to 2.01 °C (#6). TMD, the provider since #60, sends temperature and humidity and no heat index.
3. **The original mockup names the wrong source for the weather data.** The mockup says "แหล่งข้อมูลอุตุนิยมวิทยา: กรมอุตุนิยมวิทยา", and readers could think the Thai Meteorological Department vouches for the numbers (#12). Since #65 the weather data does come from the Thai Meteorological Department, and since #87 that of the day after tomorrow comes from WeatherAPI.com. The Risk Levels are still the project's own calculation.
4. **A forecast below the real weather understates the risk.** The first provider's forecast was lower than the measured weather. The project compared both providers for 2026-12-16 with 49 TMD stations at most 10 km from a Point. At 19:00 the first provider's Heat Index was 2.9 °C too low on average, and TMD's hourly forecast was 0.8 °C too low. The first provider's highest temperature of the day was 2.7 °C too low, and TMD's was 1.7 °C too low. The evidence covers one day (#60; ADR 0006).

- The impact of leaving the problem unsolved is awaiting a decision (OQ-01).
- The reason for solving the problem now is awaiting a decision (OQ-01).

## 3. Goals and success metrics

| Goal | Metric | Current value | Target value | Measured on |
|---|---|---|---|---|
| Warn the public about heat-related health risk per Province, using the Department of Health criteria (`GLOSSARY.md`) | Awaiting a decision (OQ-02) | Awaiting a decision (OQ-02) | Awaiting a decision (OQ-02) | Awaiting a decision (OQ-02) |

No source states a measurable business goal, a current value or a target value. The quality targets in #13 (page weight, load time, accessibility level) are non-functional requirements and belong in SRS §5.

The product has three non-goals.

- The product does not measure or show observed weather. History is the last TMD forecast kept of each past hour and holds no observation (#60).
- The product does not replace official warnings. The disclaimer tells readers to follow the announcements of the Thai Meteorological Department (#12).
- The product has no tools for staff. Public health staff use the same public page, and a login or internal staff tools are out of scope (X3).

## 4. Stakeholders and needs

| Group / Persona | Role in the work | Main need | Concern |
|---|---|---|---|
| General public | Reads the dashboard on a computer or a phone, with no login (`GLOSSARY.md`, #1) | Know today's heat-related Risk Level of each Province, and what to do about it (#1) | The values are forecasts and can differ from real conditions (#12) |
| Public health staff (เจ้าหน้าที่สาธารณสุข) | Use the same public page, with no login (#14, X3) | They need to explain where a Risk Level comes from when asked. This covers Bangkok from Phra Nakhon khet (#62), the NWS method, the Daily Max Heat Index, the National Heat Index as a mean, and a trend from history only (#14, stories 27 to 31) | A trend that mixes old forecasts with recorded values (#14, story 31) |
| At-risk groups and outdoor workers | Read the advice for their group at each Risk Level | They need advice that fits their situation. The need comes from the column "คำแนะนำสำหรับกลุ่มเสี่ยงและผู้ปฏิบัติงานกลางแจ้ง" of the advice table in the prototype ([`prototypes/dashboard-layout/index.html`](https://github.com/rawinan-soma/heat-health-dashboard/blob/8b9f4bc4bf8ac8f7596516d88f7bc7501e09272b/prototypes/dashboard-layout/index.html)). The page has this column as "คำแนะนำสำหรับผู้ปฏิบัติงานกลางแจ้งและกลุ่มเสี่ยง", with the wording of the Department's infographic for กลุ่มเสี่ยง (FR-19, OQ-07) | Unknown (OQ-07) |
| กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม กรมควบคุมโรค (Division of Occupational and Environmental Diseases, Department of Disease Control), the producer | Named as the producer in the footer (#12) | The producer needs to explain every Risk Level by the same method that the Thai Meteorological Department uses (ADR 0001), and the page has to meet the data terms and licences (#12) | TMD's terms for publishing the data have not been found. The owner checks them before the switch to TMD (#60, #67) |
| System operator | Deploys the system by hand and follows the runbook (#1). Receives alerts when data is missing (#13) | Learn quickly when the data fetch fails (#9, #13) | Who the operator is, is awaiting a decision (OQ-06) |

The Department of Health (source of the criteria and advice), the Thai Meteorological Department (weather data, #65), WeatherAPI.com (weather data of the day after tomorrow, #87) and the Royal Thai Survey Department through OCHA (province boundaries) supply criteria or data. They do not use the system. Their conditions are in S10.

System-level detail for each group (authentication, count, frequency, what each sees) is in SRS §2.3.

## 5. User stories

No source states a MoSCoW priority for any story, so every Priority cell is awaiting a decision (OQ-03).

| ID | As a | I want | So that | Priority (MoSCoW) | Lands in FR |
|---|---|---|---|---|---|
| US-01 | member of the general public | to see today's Risk Level of every Province on a map of Thailand (#1, #7) | I know which areas face which risk today | Awaiting a decision (OQ-03) | FR-08, FR-09, FR-10, FR-13 |
| US-02 | member of the general public | to point at or tap one Province and see its name, Province Heat Index, Risk Level and maximum temperature (#7) | I can check one Province without reading a table | Awaiting a decision (OQ-03) | FR-09, FR-14 |
| US-03 | member of the general public | to see today's National Heat Index, today's maximum temperature for the country (#1, #7), and the hottest Province (#112). The country's maximum temperature is the mean of the Provinces' maximum temperatures (OQ-08) | I get the overall picture at a glance | Awaiting a decision (OQ-03) | FR-11, FR-15 |
| US-04 | member of the general public | to see the National Heat Index forecast for the next 2 days on the trend chart (#1, #5, #19, #114; tomorrow and the day after: OQ-10) | I can plan the coming days | Awaiting a decision (OQ-03) | FR-01, FR-11, FR-16 |
| US-05 | member of the general public | to see how the National Heat Index changed over the last 5 days, continued by the forecast of today and the next days (#1, #9, #45; #20 says the past 5 days from history, which answers OQ-09 and awaits the owner's close) | I can tell whether the heat is rising or falling | Awaiting a decision (OQ-03) | FR-03, FR-11, FR-17 |
| US-06 | member of the general public | to see the five hottest Provinces with their Risk Level, also when none is dangerous (#1, #7, #92, #114) | I find the hottest Provinces quickly | Awaiting a decision (OQ-03) | FR-18 |
| US-07 | member of the general public | to pick a Province from that ranking, or from the full list of 77, and see where it is on the map (#7, #94) | I can locate it | Awaiting a decision (OQ-03) | FR-18 |
| US-08 | member of the general public | to read the Department of Health advice for each Risk Level (#1; source of the wording: OQ-07) | I know how to protect myself | Awaiting a decision (OQ-03) | FR-19 |
| US-09 | person in an at-risk group or an outdoor worker | to read the advice for my group at each Risk Level (prototype; OQ-07) | I can protect myself at work or at home | Awaiting a decision (OQ-03) | FR-19 |
| US-10 | member of the general public | to see when to call the emergency number 1669 (#1, #7, #112) | I know whom to call in a heat emergency | Awaiting a decision (OQ-03) | FR-20 |
| US-11 | member of the general public | to see when the data was last updated, and to be told when no current forecast is available (#7, #9) | I do not act on outdated information | Awaiting a decision (OQ-03) | FR-06, FR-12, FR-21, FR-22, NFR-08 |
| US-12 | member of the general public | to tell a Province with no data apart from a Province below every Risk Level ("ปกติ") (#1, #9) | I do not mistake missing data for safe conditions | Awaiting a decision (OQ-03) | FR-10, FR-12, FR-13, FR-22, NFR-23 |
| US-13 | member of the general public on a phone | to use the whole dashboard on my phone (#7, #13) | I can check the risk wherever I am | Awaiting a decision (OQ-03) | NFR-01, NFR-02, NFR-03, NFR-13, NFR-22 |
| US-14 | member of the general public who uses a screen reader or only a keyboard | to get the same Risk Level information that the map shows (#13) | I am not shut out by the map | Awaiting a decision (OQ-03) | FR-26, NFR-13, NFR-21, NFR-23 |
| US-15 | producer | the page to name the producer and the sources of the criteria and advice, the weather data and the province boundaries (#12) | we meet the data terms and licences, and readers know where the numbers come from | Awaiting a decision (OQ-03) | FR-23 |
| US-16 | producer | the page to show a disclaimer that the values are forecasts for general information and must not be the only basis for safety decisions (#12) | readers do not over-rely on the numbers | Awaiting a decision (OQ-03) | FR-23 |
| US-17 | producer | each Risk Level to come from a Heat Index computed the same way the Thai Meteorological Department computes it (ADR 0001, #6) | every Risk Level can be explained against the Department of Health criteria | Awaiting a decision (OQ-03) | FR-04, FR-07, FR-08, FR-10, NFR-16, NFR-17 |
| US-18 | system operator | to be alerted when the latest data is too old or many Provinces have no data (#9, #13) | I can fix the data fetch before the page goes blank | Awaiting a decision (OQ-03) | FR-02, FR-06, FR-24, NFR-06, NFR-09, NFR-12, NFR-18 |
| US-19 | system operator | to change the number of forecast days without changing the code (#5) | the page can show fewer days, or none, after today | Awaiting a decision (OQ-03) | FR-01, FR-16, FR-25 |
| US-20 | member of public health staff | each value to follow a rule I can explain. Each Province is read at its town and Bangkok at Phra Nakhon khet (#62), the Heat Index uses the NWS method, each day's Risk Level uses the Daily Max Heat Index, the National Heat Index is a mean of the Provinces, and the trend uses history only (#14, stories 27 to 31) | I can explain where a Risk Level comes from when someone asks | Awaiting a decision (OQ-03) | FR-07, FR-08, FR-09, FR-11, FR-17 |
| US-21 | member of the general public | to compare today's mean Heat Index of the six Regions in one chart, where a Region with too few values says so (#92, #95) | I know which Region is hotter | Awaiting a decision (OQ-03) | FR-28 |
| US-22 | member of the general public | to see how many Provinces are at each of the four Risk Levels today (#92, #96, #114) | I know how widespread the heat is | Awaiting a decision (OQ-03) | FR-15 |
| US-23 | member of the general public | to zoom the map to one Region and back to the whole country (#92, #97) | I can see and tap small Provinces that lie close together | Awaiting a decision (OQ-03) | FR-13, FR-14, FR-18 |
| US-24 | member of the general public | to open an explanation at each card and chart, the Province Ranking and the map (#114) | I know where a number comes from and what it means | Awaiting a decision (OQ-03) | FR-30 |

## 6. Scope

### 6.1 In scope

| # | In scope | Reason / source |
|---|---|---|
| S1 | **The product is a public Thai-language web dashboard.** Anyone can open it. There is no login. The page is named "สถานการณ์ดัชนีความร้อนและการแจ้งเตือนภัยสุขภาพ (Heat Index Dashboard)" (OQ-11, #114). | `GLOSSARY.md`; #1 (scope; out of scope: login) |
| S2 | **The page has the sections of the mockup and the charts of #92.** It has a Risk Level map by Province, and cards for the number of Provinces at each of the four Risk Levels, the maximum temperature (OQ-08), the National Heat Index and the hottest Province. It has a chart of the 5-day trend with the Outlook, and the Province Ranking, which shows the five hottest Provinces and all 77 on request. It has a chart of the Region Heat Index of the six Regions. It also has the Department of Health advice table and the emergency number 1669. | #1 (scope); #7 (layout); #45 (Outlook); #92 (count cards, ranking); #112 (hottest Province); #94 (all 77); #95 (Regions); #114 (four Risk Levels, five Provinces, forecast on the chart only) |
| S3 | **The page covers all 77 Provinces, measured at 77 Points, one each.** The Points are the town of 76 Provinces and the centre of Phra Nakhon khet for Bangkok (#62). The Point file is on `main` (`data/thai_mueang_and_bkk_khet_coordinates.csv`, #16). | `GLOSSARY.md` (Point, Province, Province Heat Index); #1; #16; #62 (replaces #10) |
| S4 | **The Risk Level follows the Department of Health criteria.** The levels are เฝ้าระวัง, เตือนภัย, อันตราย and อันตรายมาก. A value below 27.0 °C has no Risk Level and is shown in pale blue as "ปกติ" (#112). The page uses the criteria as the mockup shows them, without change, and the advice wording of the Department's infographic that the owner chose (FR-19). The wording is in `src/lib/advice.ts` (OQ-07). | `GLOSSARY.md` (Risk Level); #1; #3; #16 |
| S5 | **The project computes the Heat Index with the NOAA/NWS method,** which is the method the Thai Meteorological Department uses. No provider's heat index is used, stored or shown. | ADR 0001; #6; #60 |
| S6 | **The page shows the forecast for the next 2 days,** which are tomorrow and the day after (OQ-10). The number of days is a setting, from 0 to 2 (#65). The day after tomorrow comes from WeatherAPI.com, because TMD's forecast for it usually ends before the afternoon (#87). | #5, #65, #87; ADR 0008 |
| S7 | **The 5-day trend uses history data only.** A day with no history data has no point on the trend. #20 says the past 5 days, so today is not one of them (OQ-09, awaiting the owner's close). Since #65 history is the last TMD value kept of each past hour and holds no observation. The Outlook that follows the trend on the chart comes from the forecast (#45). | #1; #9; #20; #45; #65 |
| S8 | **The TMD forecast API is the source of the weather data the page shows, except for the day after tomorrow, which comes from WeatherAPI.com only.** Neither source fills in for the other. | #60, #65, #87; ADR 0006 and ADR 0008 |
| S9 | **The layout serves large screens and phones.** It began from prototype variant A ("Infographic grid") and was arranged again in #92 and #114. Phones get a single column. | #7; #22; #92; #114 |
| S10 | **The footer names the producer and the sources and has the disclaimer,** in the wording decided in #12, with no links. | #12; #22; #65 and #87 (weather line); #4 (CC BY-IGO licence) |
| S11 | **The reader can interact with the map.** A tooltip shows when a reader points at or taps a Province, and another tap pins or unpins it. A tap on a name in the Province Ranking highlights that Province on the map. A choice in the map's title band zooms the map to one Region, and nothing else on the page changes. | #7; #21; #92, #97 |
| S12 | **The page has states for missing and outdated data.** A Province with no data is shown in grey as "ไม่มีข้อมูล", and a warning bar appears when no current forecast is left. | #1; #9; #18 |
| S13 | **The system operator gets an alert** when the data is too old or too many Provinces have no data. | #9; #13; #15; #18 |
| S14 | **The page supports phones and assistive technology.** Every Province's Risk Level can be read from the Province list or from a text alternative to the map. | #13; #14 (story 22); #21; #24 |
| S15 | **The reader can learn where every number comes from.** A button at the data time, each card and chart, the Province Ranking and the map opens a dialog with a short explanation in the owner's words. | #114 |

### 6.2 Out of scope

This list names what the scope leaves out, so nobody adds an item back without reopening the decision.

| # | Out of scope | Why, and where it was decided |
|---|---|---|
| X1 | **Export of the dashboard as an infographic image** | Postponed until after the first version, #1 (Out of scope). Built since as the **Dashboard Image** (#48; ADR 0005). #48 holds its requirements; this document set has none for it |
| X2 | **A view for each Bangkok khet** | In the first version Bangkok is shown as one Province. #1 (Out of scope) |
| X3 | **Login, or internal tools for staff** | #1 (Out of scope) |
| X4 | **A "check your province" section** (prototype variant C, "เช็กจังหวัดของคุณ") | Not chosen. #7 (decision, item 4) |
| X5 | **A day selector on the map.** The map shows today only; the forecast appears on the trend chart. | #7 (decision, item 3) |
| X6 | **Free map zoom, pan, background map or map tiles.** The map zooms only to one of the six Regions (S11). | #7 (decision, item 2); #92, #97 |
| X7 | **Forecast of 3 days ahead** (today plus 3 days, as first planned) | The page shows at most 2 days ahead, and refuses a setting above 2. #5; #65 |
| X8 | **A fallback source, or values merged from two sources** | Each day has one source, which is WeatherAPI.com for the day after tomorrow and TMD for every other day. Neither source fills in for the other. #65; #87; ADR 0008 |
| X9 | **Showing or classifying with the weather provider's own heat index** | TMD sends none, and the formula of the first provider's was undocumented. #6; #60; ADR 0001 |
| X10 | **A section on the page that explains the calculation, "ค่าคาดการณ์" (forecast) labels on the cards and the map, and links to outside websites** | #12 ("สิ่งที่ไม่มี"). Since #114 the explanations are in dialogs that the reader opens (S15) |
| X11 | **The mockup line "แหล่งข้อมูลอุตุนิยมวิทยา: กรมอุตุนิยมวิทยา"** | The line could suggest that the Thai Meteorological Department vouches for the Risk Levels. The footer names it as a source of the forecast instead, "ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com". #12; #65; #87 |
| X12 | **Dark mode** | Light mode only. #11 |
| X13 | **A 1669 button that places a call, and a 1669 button fixed on screen on phones** | 1669 is text only, with no call link. On phones it sits in the footer. #7 (decision) |
| X14 | **Filling trend days that were never fetched** | A past day shows only the hours that were fetched for it, so the trend starts empty and gains a day a day. #1; #65 |

### 6.3 Later phases

- The export of the dashboard as an infographic image (X1) was built after the first version as the Dashboard Image (#1, #48).
- A forecast of 3 days ahead (X7) is a proposal without a decision. It needs a fetch of 3 days after today and a higher limit on the setting (#65).

## 7. Milestones

| Milestone | Target date | Pass criteria |
|---|---|---|
| No source states a milestone or a target date | Awaiting a decision (OQ-04) | Awaiting a decision (OQ-04) |

## 8. Approval and change history

| Version | Date | Author | Change | Approver |
|---|---|---|---|---|
| 0.9 | 2026-12-29 | Claude, for the repository owner | The second round of the users' feedback (#114): §1, US-03, US-04, US-06, US-22, S1, S2, S9, X5 and X10. New: US-24 and S15 for the explanations | |
| 0.8 | 2026-12-29 | Claude, for the repository owner | The page as its users asked for it (#112): §1, US-03, US-10, S2 and S4 | |
| 0.7 | 2026-12-29 | Claude, for the repository owner | One writing style for the whole set. The document marks each item that is awaiting a decision. US-05, S2 and S7 now name the Outlook on the trend chart (#45). No scope item changed | |
| 0.6 | 2026-12-23 | Craftman for the repository owner | New layout, count cards and Province Ranking (#92, #93): §1, US-03, US-06, US-07, S2, S9 and S11. The list of all 77 Provinces (#94): US-07 and S2. The chart of the Regions (#95): §1, US-21 and S2. The chart of the Provinces at each level (#96): §1, US-22 and S2. The map's zoom to a Region (#97): US-23, S11 and X6 | |
| 0.5 | 2026-12-23 | Craftman for the repository owner | The day after tomorrow comes from WeatherAPI.com (#87): §2 item 3, §4, S6, S8, S10, X8 and X11 | |
| 0.4 | 2026-12-17 | Craftman for the repository owner | TMD is the only provider (#68): §2 items 2 to 4, the non-goals, the producer in §4, US-19, S5, S8 and X9. X1 and §6.3 name the Dashboard Image that #48 added. §4, US-03, S1 and S4 give the answers of OQ-07, OQ-08 and OQ-11 | |
| 0.3 | 2026-12-17 | Craftman for the repository owner | The page shows TMD data only (#65): S6, S8, S10, X7, X8, X11, X14 and §6.3 | |
| 0.2 | 2026-12-14 | Document-writer (AI agent), for the same command | Folded in spec #14 and tickets #15 to #24: the problem statement (§2 item 1), public health staff as a user group (§4, US-20), the Point file (S3), the trend as the past 5 days (S7), Risk Levels on the forecast (US-04), and the text alternative (S14). Filled the "Lands in FR" column from SRS §6.2.3. Replaced the provisional OQ IDs with the final IDs of SRS §6.4. | |
| 0.1 | 2026-12-13 | Document-writer (AI agent), for the repository owner's command `complete-document heat-health-dashboard` | First draft | |
