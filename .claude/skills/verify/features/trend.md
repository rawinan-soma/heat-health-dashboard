# Trend

After the ranking on a phone, and beside the map on a wider screen, the page charts eight days of the National Heat Index (`แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน`, under it `ดัชนีความร้อนสูงสุดเฉลี่ยทั้งประเทศ`). The first five are the **Trend**, the five days before today, from the TMD hours kept of those days, whatever the age of their Points. Each Trend day with values has a filled marker in the colour of its Risk Level, consecutive days are joined by a solid line, and a day without values has no marker, which breaks the line. The last three are the **Outlook**, today and as many days after it as `FORECAST_DAYS` (0 to 2, default 2), and the heading counts them. Each Outlook day with a value has a hollow marker ringed in its level's colour, and a dashed line runs through them, joined to yesterday's marker when yesterday has one; otherwise it starts at today, so it never crosses a past day and the gap over the days without values stays open. The column of today is shaded and labelled `วันนี้`. Every day is labelled in Thai (`8 ธ.ค.`) with its value or `—` under it, the Outlook's in grey, and a legend under the chart names the solid line `ข้อมูลย้อนหลัง` and the dashed one `ค่าคาดการณ์`.

Under the legend, notes say what a reader must know about a forecast day (#114, before that on the forecast cards). Tomorrow counts as a Partial Day when its hours stop before 18:00 with none missing in between, and then has the note `14 ธ.ค.: ข้อมูลถึง 11.00 น.`, the earliest last hour among the Provinces (ADR 0007). The day after tomorrow comes from WeatherAPI alone (#87), each Point until 24 hours after its own fetch, and always has the note `15 ธ.ค.: ที่มา WeatherAPI.com`, with a value or without. TMD never fills it. When no Point has an unexpired forecast, the Outlook days stay on the chart with `—` and no marker or dashed line, and the Trend keeps its days. An expired Point never fills an Outlook day. A visually hidden table gives screen readers the Trend's days, values and levels (the Outlook rows come with #46).

## Sub-features

- `trend-points` draws one marker per day with values, with `data-date`, `data-value`, `data-level` and `data-source="trend"`.
- `trend-outlook` draws one hollow marker per Outlook day with a value (`data-source="outlook"`), the first the value of the averages card, and the dashed `path[data-source="outlook"]` through them, from yesterday's marker when yesterday has one and from today's otherwise.
- `trend-outlook-missing` keeps the three Outlook days labelled with `—`, with no Outlook marker and no dashed line, when every Point has expired or none was ever fetched.
- `trend-today` shades today's column (`rect.today[data-date]`) and labels it `วันนี้`.
- `trend-legend` names the solid line `ข้อมูลย้อนหลัง` and the dashed line `ค่าคาดการณ์` under the chart.
- `trend-partial-day` notes how far the data of tomorrow goes when it is a Partial Day, on the page and the Dashboard Image, and has no such note once a fetch completes the day.
- `trend-source` names WeatherAPI.com for the day after tomorrow, on the page and the Dashboard Image, with a value or without.
- `trend-weatherapi-fails` shows that day as `—` with its source while every other day keeps its value.
- `trend-forecast-days` shows as many days after today as `FORECAST_DAYS`, in the chart, the heading and the notes.
- `forecast-days-refused` stops the server at start when `FORECAST_DAYS` is above 2.
- `trend-gap` leaves a day without values without a marker and breaks the line there.
- `trend-partial` keeps the marker of a day that at most 10 Provinces lack, in whole or any hour from 10:00 to 18:00 (averaged over the others), and leaves a day that 11 or more lack without a marker.
- `trend-labels` names all eight days and shows each value, or `—`, under its day.
- `trend-table` gives the same values and level names as a table for screen readers.
- `trend-first-day` leaves the five past days empty on the day of the first fetch, and gains one marker a day after it.

## How to get to it (user POV)

- Open `/` and scroll past the map to the section headed `แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน`.

## Driving it with control.ts

Preconditions:

- The server clock 2026-12-13 08:00 Asia/Bangkok (the default), so the trend covers 2026-12-08 to 12-12.

- **Four days and a gap.** Run `C launch --run trend --scenario trend`. Launch fetches at 06:01 on 2026-12-08, 12-09, 12-11, 12-12 and 12-13 (`TREND_FETCHES_AT` in `tests/e2e/database.ts`), each before the last bringing its own day alone; there is no fetch on 12-10. Then run `C drive trend --run trend`. `ok: true`, `pinned.trend: true`, `points: 4`, `lines: 2`, and `shown` is `2026-12-08 35.0`, `2026-12-09 38.2`, `2026-12-10 -`, `2026-12-11 40.5`, `2026-12-12 44.4`. The values are pinned in `expectedTrend` in `tests/e2e/scenario.ts`. The Outlook is `outlookPoints: 3`, `dashedLines: 1`, `dashedFrom: 2026-12-12`, `today: 2026-12-13`, and `outlook` is `2026-12-13 38.2`, `2026-12-14 37.2`, `2026-12-15 36.4` (WeatherAPI's). `notes` is `15 ธ.ค.: ที่มา WeatherAPI.com`. The recipe checks today's Outlook value against the averages card, compares the Outlook and its notes with the scenario's pins when it has them, and reports any difference in `mismatches`. Repeat with `--browser firefox` and `--viewport 360x800`.
- **Too few Provinces.** In the `trend` run, 10 Provinces failed on 12-11 (`fetch-3.log` lists them), and 12-11 still shows `40.5`. Run `C launch --run few --scenario trend-few --no-build`, where 11 Provinces failed, then `C drive trend --run few`. `ok: true`, `points: 3`, `lines: 1`, and `shown` has `2026-12-11 -`.
- **Rows behind it.** `C doctor --run trend` prints `point_hour by day`: 77 Points on each of 12-08, 12-09 and 12-12, 67 on 12-11 and none on 12-10.
- **First day.** On the baseline run (`e2e`), `C drive trend --run <baseline>` shows no Trend marker and no solid line, then `outlookPoints: 3` and one dashed line from 12-13 (`dashedFrom`). `outlook` is 38.3, 37.3 and 36.4 (TMD's own hours of 12-15 would read 37.3), and `pinned.outlook` is `true`.
- **The next morning.** Run `C launch --run morning --now 2026-12-13T22:01:00Z`, the baseline fetch served at 05:01 on 12-14, 23 hours later, before its Points expire (the e2e `NEXT_MORNING_URL` server). Then `C drive trend --run morning`. The first day is now a Trend day: one marker, on 12-13, `outlookPoints: 2` (12-14 and 12-15; WeatherAPI gave only 12-15 at that fetch, which comes from TMD now, and nothing for 12-16) and `dashedFrom` is `2026-12-13`.
- **Every Point expired.** Run `C launch --run expired --scenario expired`, then `C drive trend --run expired`. The fetch is 26 hours old at the server's clock, so `outlookPoints: 0`, `dashedLines: 0`, `outlook` is three `-`, and the Trend still has its one marker, 38.2 on 12-12 (both of `pinned` are `true`).
- **Fewer days.** Run `C launch --run one --forecast-days 1`, then `C drive trend --run one`: `outlook` is 38.3 and 37.3, the heading says `การคาดการณ์ 2 วัน`, and `notes` is `[]`, since no day comes from WeatherAPI. With `--forecast-days 0`, `outlook` has today alone and there is no dashed line. This shows the number of days changes with configuration only.
- **More than two days refused.** `FORECAST_DAYS=3 DATABASE_PATH=:memory: PORT=<a free port> node build` exits 1 and names `FORECAST_DAYS` and the limit in its message. `tests/e2e/forecast-days.test.ts` checks the same.
- **WeatherAPI fails.** Run `C launch --run wf --scenario weatherapi-fails`, then `C drive trend --run wf`. `pinned.outlook: true`: the last day is `2026-12-15 -` and keeps its note, and the rest is as in the baseline run.
- **A day with data only to 11:00, then completed.** Run `C launch --run short --scenario short-days --now 2026-12-13T12:00:00Z`, then `C drive trend --run short`. `pinned.outlook: true`: `2026-12-14 36.3`, and `notes` is `14 ธ.ค.: ข้อมูลถึง 11.00 น.` and `15 ธ.ค.: ที่มา WeatherAPI.com`. Then run `C fetch --run short --scenario full --at 2026-12-13T11:01:00Z` (the 18:00 slot) and `C drive trend --run short` again: `2026-12-14 37.2`, and the first note is gone.
- **No data.** `C launch --run empty --scenario empty`, then `C drive trend --run empty`: eight labelled days, every value `—`, no marker and no line. The note of WeatherAPI.com stays.
- **Proof.** `trend.png` (the section) and `trend.aria.yml` with `result.json` in `evidence/trend-<browser>-<viewport>/`, and the `point_hour by day` line from `C doctor`.

## Gotchas

- The pins hold while the server's clock stays on 2026-12-13 in Bangkok. A `--now` on a later date moves the window: launch `trend` with `--now 2026-12-14T01:00:00Z` and the recipe ends with exit 1 and a mismatch, because the first day is 12-09. That run also has an empty Outlook, since every Point has expired by then.
- `C fetch` adds one fetch at a time: to build the trend by hand, run it with `--at` on 06:01 of each day you want (for example `2026-12-08T23:01:00Z` for 12-09). One TMD fetch holds today and the two days after it whole, so a day you skip still has the values of an earlier forecast; the `trend` scenario answers one day per fetch to make its gap.
- A past day holds the last TMD forecast of each hour, not observations. The fake answers the recorded hours of `src/lib/server/testing/fake-tmd.ts`, moved to the day of the fetch.
- The chart's markers are `aria-hidden`; the legend and the table are what a screen reader reads. The `trend.aria.yml` snapshot shows them.
- The Outlook takes no value of its own: today is the averages card and the later days are `forecast` of the read model.
