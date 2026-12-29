# Executive Summary: Heat Health Dashboard

| | |
|---|---|
| **Prepared for** | The project owner and the producing division named on the page |
| **Prepared by** | Document-writer (AI agent), from the system on the `main` branch |
| **Date** | 2026-12-29 |
| **Version** | Version 1.0.0 of the system, with the changes of #87, #89, #93 to #97, #112 and #114 |
| **Full documentation** | Product and technical specifications in `docs/specs/`, operator runbook in `docs/runbook.md`, change history in `CHANGELOG.md` |

---

## 1. Overview

The Heat Health Dashboard is a free, public web page in Thai that shows how dangerous today's heat is for health in each of Thailand's 77 Provinces.
It uses the Department of Health's heat index levels, so the warning on the page matches the Department's advice.
Anyone can open it on a computer or a phone, with no login.
Version 1.0.0 is built and tested. It is not yet running on the real server.

## 2. Problem and Need

During hot weather, people and public health staff have no single place to see, at a glance, which Provinces are at risk today by the Department of Health's levels.

- **Numbers do not match the advice.** The "feels like" figure in weather apps uses a different formula, so its level can differ from the Department's.
- **The information is scattered.** No page shows the most dangerous Provinces together with what to do about them.
- **Scale of the problem.** No source yet gives figures on how many people this affects.

## 3. Objectives and Scope

**Objectives**

1. Show each Province's heat risk today, worked out the same way the Thai Meteorological Department works out its heat index.
2. Tell people what to do at each level, and how to call for help.

**In scope:** one public Thai page; today's map, which zooms to a Region; national figures; a short forecast; a 5-day trend; the five hottest Provinces, with a list of all 77; the mean of each Region; the number of Provinces at each level; an explanation of each figure; the Department of Health advice; the emergency number 1669; a button that saves the page as an image.

**Out of scope:** logins or staff-only tools; a separate view for each Bangkok district; zooming the map freely or choosing another day on it; a forecast further than 2 days ahead.

## 4. How the System Works

**Primary users:** the general public, and public health staff who need to explain a level.
Operators keep it running.

1. Every hour, the system collects the hourly weather forecast of the Thai Meteorological Department for 77 places, one in each Province: the main town, or for Bangkok the centre of Phra Nakhon district. For the day after tomorrow only, it uses the forecast of WeatherAPI.com, because the Department's forecast for that day usually ends before the afternoon heat.
2. It works out each Province's highest heat index of the day and gives it one of four levels: watch, warning, danger and extreme danger. Below the lowest level, the Province shows as normal. Bangkok takes the value of Phra Nakhon district.
3. The page colours the map by level and shows the national average for today. One chart shows that average for the past 5 days, today and the next 2 days. Each past day uses the last forecast kept for it.
4. It shows the number of Provinces at each level in four cards, ranks the five hottest Provinces, compares the six Regions, and shows the advice for each level and the number 1669. A button beside each figure or chart opens an explanation of where it comes from.
5. A Province with no data shows as "no data", never as safe. A Province that could not be collected keeps its last values for at most 24 hours. If no recent forecast is left, a banner at the top says so. The page always says when its data was collected.

## 5. Expected Benefits

| Type | Benefit | Evidence / baseline |
|---|---|---|
| Quantitative | The page loads quickly on a phone. | Measured at about 301 KB compressed. Every release is blocked if it grows past set limits. |
| Quantitative | The level shown always matches the number shown. | Checked against published reference values and the official heat index chart. |
| Qualitative | Staff can explain every level when asked. | The page explains each figure. Each rule is also fixed in writing: the formula, the daily highest value, and one place in each Province, Phra Nakhon district for Bangkok. |
| Qualitative | People who use a screen reader or a keyboard get the same information. | Checked automatically to the international accessibility standard before every release. |
| Usage and health impact | Not yet known. | Baseline not yet measured. |

## 6. Security and Compliance

The page collects no personal data and has no login.

- **Secret keys stay off the record.** The keys of both weather services are kept only on the server, never in the project files or the logs.
- **Data terms are not confirmed yet.** No clear terms from the Thai Meteorological Department for publishing its forecasts were found, so the owner must ask the department before the page is opened to the public. Meanwhile the page names its data sources, states that the values are forecasts, and shows a forecast for today and the days ahead for at most 24 hours after it was collected. The trend chart shows the values kept for the past 5 days.
- **WeatherAPI.com's terms.** They require the page to name WeatherAPI.com, and they allow a forecast to be kept for at most 24 hours. The page names it, and the nightly backup leaves its data out. The nightly snapshot of the whole server still holds that data for up to 7 nights, so the owner must decide what to do about it.
- **Map licence.** The Province boundaries come from the Royal Thai Survey Department through the United Nations OCHA data service, and their licence is credited.

## 7. Resources and Timeline

**Resources:** the Thai Meteorological Department's forecast service; the free plan of WeatherAPI.com; one small server on the in-house virtual machine host; a free uptime monitor that emails operators when the page has no usable data.

| Milestone | Target date |
|---|---|
| Version 1.0.0 built and tested | 2026-12 (done) |
| Work merged into the main version of the project | 2026-12-24 (done) |
| Final review and approval to release | Not yet set |
| First install on the real server | Not yet set |

## 8. Key Risks

| Risk | Level | Response |
|---|---|---|
| The setup has never run on the real server. | High | The first install follows the runbook step by step, with every check it lists. |
| The Thai Meteorological Department's service stops, or the access token for it expires. There is no second source for today and tomorrow. | Medium | The page keeps the last values for at most 24 hours and then says that it has no data. An alert goes out after 3 hours without new data. The runbook says how to renew the token before it expires. |
| WeatherAPI.com stops, or its key or monthly quota runs out. | Low | Only the day after tomorrow is affected, and shows "no data" once its last values are 24 hours old. No alert goes out. It shows in the log, which the weekly check reads. |
| No clear terms from the Thai Meteorological Department for publishing its data were found. | High | The owner asks the department, and the page does not open to the public before the answer. |
| Forecasts differ from real conditions. | Medium | The page says the values are forecasts and points to official announcements. |

## 9. Decisions and Support Requested

- [ ] Ask the Thai Meteorological Department for its terms for publishing the forecasts, and for how long the access token works. Both answers are needed before the page is opened to the public.
- [ ] Decide what to do about the WeatherAPI.com data in the nightly server snapshots.
- [ ] Assign an operator to do the first install and the release checklist in the runbook.
- [ ] Set the success measures (for example visits during heat waves), so benefits can be reported.

## 10. Current Status and Next Steps

All planned work for version 1.0.0 is finished, tested and merged into the main version. It is not yet installed on the real server.
Once the Thai Meteorological Department has answered on its terms, an operator installs it on the server by following the runbook, then runs the release checklist.
The next step is to ask the Thai Meteorological Department, as in section 9.
