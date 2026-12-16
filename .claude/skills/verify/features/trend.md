# Trend

On a phone after the dangerous-Province lists, and on a wide screen in the right column beside the cards and the forecast, the page charts eight days of the National Heat Index (`แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน`, under it `ดัชนีความร้อนเฉลี่ยทั้งประเทศ`). The first five are the **Trend**, the five days before today from recorded WeatherAPI history only. Each Trend day with history has a filled marker in the colour of its Risk Level, consecutive days are joined by a solid line, and a day without history has no marker, which breaks the line. The last three are the **Outlook**, today and the next two days, taken from today's card and the forecast cards of the Forecast Set on show. Each Outlook day with a value has a hollow marker ringed in its level's colour, and a dashed line runs through them, joined to yesterday's marker when yesterday has history; otherwise it starts at today, so it never crosses a past day and the gap over the days without history stays open. The column of today is shaded and labelled `วันนี้`. Every day is labelled in Thai (`8 ธ.ค.`) with its value or `—` under it, the Outlook's in grey, and a legend under the chart names the solid line `ข้อมูลย้อนหลัง` and the dashed one `ค่าคาดการณ์`. When the set has expired or there is none, the Outlook days stay on the chart with `—` and no marker or dashed line. A forecast never fills a Trend day, and history never fills an Outlook day. A visually hidden table gives screen readers the Trend's days, values and levels (the Outlook rows come with #46).

## Sub-features

- `trend-points` draws one marker per day with history, with `data-date`, `data-value`, `data-level` and `data-source="trend"`.
- `trend-outlook` draws one hollow marker per Outlook day with a value (`data-source="outlook"`), each the value of today's card or that day's forecast card, and the dashed `path[data-source="outlook"]` through them, from yesterday's marker when yesterday has history and from today's otherwise.
- `trend-outlook-missing` keeps the three Outlook days labelled with `—`, with no Outlook marker and no dashed line, when the Forecast Set has expired or there is none.
- `trend-today` shades today's column (`rect.today[data-date]`) and labels it `วันนี้`.
- `trend-legend` names the solid line `ข้อมูลย้อนหลัง` and the dashed line `ค่าคาดการณ์` under the chart.
- `trend-gap` leaves a day without history without a marker and breaks the line there.
- `trend-partial` keeps the marker of a day that at most 10 Provinces lack history for, or hold it without every hour from 10:00 to 18:00 (averaged over the others), and leaves a day that 11 or more lack without a marker, like a day without history.
- `trend-labels` names all eight days and shows each value, or `—`, under its day.
- `trend-table` gives the same values and level names as a table for screen readers.
- `trend-history-only` takes no value from a forecast, even for a day the Forecast Set holds hours of.
- `trend-short-dropped` keeps no history from an answer with fewer than 24 hours, so that day has no marker.

## How to get to it (user POV)

- Open `/` and scroll past the map to the section headed `แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน`.

## Driving it with control.ts

Preconditions:

- The server clock 2026-12-13 12:00 Asia/Bangkok (the default), so the trend covers 2026-12-08 to 12-12.

- **Four days and a gap.** Run `C launch --run trend --scenario trend`. Launch fetches at 06:01 on 2026-12-09, 12-10, 12-12 and 12-13 (`TREND_FETCHES_AT` in `tests/e2e/database.ts`), each appending its yesterday's history; there is no fetch on 12-11, so 12-10 has none. Then run `C drive trend --run trend`. `ok: true`, `pinned: true`, `points: 4`, `lines: 2`, and `shown` is `2026-12-08 33.9`, `2026-12-09 37.0`, `2026-12-10 -`, `2026-12-11 39.3`, `2026-12-12 43.2`. The values are pinned in `expectedTrend` in `tests/e2e/scenario.ts`. The Outlook is `outlookPoints: 3`, `dashedLines: 1`, `dashedFrom: 2026-12-12`, `today: 2026-12-13`, and `outlook` is `2026-12-13 37.7`, `2026-12-14 38.0`, `2026-12-15 36.4`; the recipe checks each Outlook value against today's card and the forecast cards rather than a pin, and reports any difference in `mismatches`. Repeat with `--browser firefox` and `--viewport 360x800`.
- **Too few Provinces.** In the `trend` run, 10 Provinces lack the history of 12-11 (`fetch-3.log` lists their `history point <code> of 2026-12-11: HTTP 500` lines), and 12-11 still shows `39.3`. Run `C launch --run few --scenario trend-few --no-build`, where 11 Provinces lack it, then `C drive trend --run few`. `ok: true`, `points: 3`, `lines: 1`, and `shown` has `2026-12-11 -`.
- **History rows behind it.** `C doctor --run trend` prints `history_hour by day`: 77 Points and 1848 hours on each of 12-08, 12-09 and 12-12, and 67 Points and 1608 hours on 12-11. `history_points` is 77 on the first attempt of each fetch, and 67 on the third fetch's.
- **One fetch.** The baseline run (`e2e`) has history of 12-12 only: `C drive trend --run <baseline>` shows one Trend marker, on 12-12, no solid line, then `outlookPoints: 3` and one dashed line from 12-12 (`dashedFrom`).
- **No history yesterday.** Run `C launch --run morning --now 2026-12-13T22:01:00Z`, the baseline fetch served at 05:01 on 12-14, 23 hours later, before the set expires (the e2e `NEXT_MORNING_URL` server). Then `C drive trend --run morning`. Yesterday 12-13 has no history, so the Trend has one marker, on 12-12, `outlookPoints: 2` (12-14 and 12-15; the set holds no 12-16) and `dashedFrom` is `2026-12-14`: the dashed line starts at today and does not reach back to 12-12. The recipe reports a dashed line that starts before yesterday in `mismatches`.
- **Expired set.** Run `C launch --run expired --fetch-at 2026-12-11T23:01:00Z`, then `C drive trend --run expired`. The set is 30 hours old at the server's clock, so `outlookPoints: 0`, `dashedLines: 0`, `outlook` is three `-`, and the Trend still has its one marker, on 12-11.
- **Short answers dropped.** Run `C launch --run short --scenario history-short`, then `C drive trend --run short`. `points: 0`, every value `—`, and `fetch-1.log` lists `history point <code> of 2026-12-12: 13 of 24 hours, dropped` for every Point. The forecast cards still show today, so the trend ignores the set's hours.
- **No data.** `C launch --run empty --scenario empty`, then `C drive trend --run empty`: eight labelled days, every value `—`, no marker and no line.
- **Proof.** `trend.png` (the section) and `trend.aria.yml` with `result.json` in `evidence/trend-<browser>-<viewport>/`, and the `history_hour by day` line from `C doctor`.

## Gotchas

- The pins hold for the default clocks only. With `--now` the window moves and the recipe reports a mismatch.
- `C fetch` adds one fetch at a time: to build the trend by hand, run it with `--at` on 06:01 of each day you want (for example `2026-12-08T23:01:00Z` for 12-09), skipping a day to make a gap.
- WeatherAPI's history is its archived forecast, not observations. The fake answers the recorded Phitsanulok day of 2026-12-12 filled to 24 hours (see `src/lib/server/testing/fake-weatherapi.ts`).
- The chart's markers are `aria-hidden`; the legend and the table are what a screen reader reads. The `trend.aria.yml` snapshot shows them.
- The Outlook takes no value of its own: it is today's card and the forecast cards (`national` and `forecast` of the read model), so a wrong Outlook value is a wrong card first.
