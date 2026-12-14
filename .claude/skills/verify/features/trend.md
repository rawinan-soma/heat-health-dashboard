# Trend

On a phone after the dangerous-Province lists, and on a wide screen in the right column beside the cards and the forecast, the page charts the National Heat Index of the five days before today (`แนวโน้ม 5 วันที่ผ่านมา`), from recorded WeatherAPI history only. Each day with history has a marker in the colour of its Risk Level, consecutive days are joined by a line, and a day without history has no marker, which breaks the line. Every day is labelled in Thai (`8 ธ.ค.`) with its value or `—` under it, and a visually hidden table gives screen readers the same days, values and levels. A forecast never fills a day.

## Sub-features

- `trend-points` draws one marker per day with history, with `data-date`, `data-value` and `data-level`.
- `trend-gap` leaves a day without history without a marker and breaks the line there.
- `trend-partial` keeps the marker of a day that at most 10 Provinces lack history for (averaged over the others), and leaves a day that 11 or more lack without a marker, like a day without history.
- `trend-labels` names all five days and shows each value, or `—`, under its day.
- `trend-table` gives the same values and level names as a table for screen readers.
- `trend-history-only` takes no value from a forecast, even for a day the Forecast Set holds hours of.
- `trend-short-dropped` keeps no history from an answer with fewer than 24 hours, so that day has no marker.

## How to get to it (user POV)

- Open `/` and scroll past the map to the section headed `แนวโน้ม 5 วันที่ผ่านมา`.

## Driving it with control.ts

Preconditions:

- The server clock 2026-12-13 12:00 Asia/Bangkok (the default), so the trend covers 2026-12-08 to 12-12.

- **Four days and a gap.** Run `C launch --run trend --scenario trend`. Launch fetches at 06:01 on 2026-12-09, 12-10, 12-12 and 12-13 (`TREND_FETCHES_AT` in `tests/e2e/database.ts`), each appending its yesterday's history; there is no fetch on 12-11, so 12-10 has none. Then run `C drive trend --run trend`. `ok: true`, `pinned: true`, `points: 4`, `lines: 2`, and `shown` is `2026-12-08 33.9`, `2026-12-09 37.0`, `2026-12-10 -`, `2026-12-11 39.3`, `2026-12-12 43.2`. The values are pinned in `expectedTrend` in `tests/e2e/scenario.ts`. Repeat with `--browser firefox` and `--viewport 360x800`.
- **Too few Provinces.** In the `trend` run, 10 Provinces lack the history of 12-11 (`fetch-3.log` lists their `history point <code> of 2026-12-11: HTTP 500` lines), and 12-11 still shows `39.3`. Run `C launch --run few --scenario trend-few --no-build`, where 11 Provinces lack it, then `C drive trend --run few`. `ok: true`, `points: 3`, `lines: 1`, and `shown` has `2026-12-11 -`.
- **History rows behind it.** `C doctor --run trend` prints `history_hour by day`: 126 Points and 3024 hours on each of 12-08, 12-09, 12-11 and 12-12, and `history_points` 126 on the first attempt of each fetch.
- **One fetch.** The baseline run (`e2e`) has history of 12-12 only: `C drive trend --run <baseline>` shows one marker, on 12-12, and no line.
- **Short answers dropped.** Run `C launch --run short --scenario history-short`, then `C drive trend --run short`. `points: 0`, every value `—`, and `fetch-1.log` lists `history point <code> of 2026-12-12: 13 of 24 hours, dropped` for every Point. The forecast cards still show today, so the trend ignores the set's hours.
- **No data.** `C launch --run empty --scenario empty`, then `C drive trend --run empty`: five labelled days, no marker.
- **Proof.** `trend.png` (the section) and `trend.aria.yml` with `result.json` in `evidence/trend-<browser>-<viewport>/`, and the `history_hour by day` line from `C doctor`.

## Gotchas

- The pins hold for the default clocks only. With `--now` the window moves and the recipe reports a mismatch.
- `C fetch` adds one fetch at a time: to build the trend by hand, run it with `--at` on 06:01 of each day you want (for example `2026-12-08T23:01:00Z` for 12-09), skipping a day to make a gap.
- WeatherAPI's history is its archived forecast, not observations. The fake answers the recorded Phitsanulok day of 2026-12-12 filled to 24 hours (see `src/lib/server/testing/fake-weatherapi.ts`).
- The chart's markers are `aria-hidden`; the table is what a screen reader reads. The `trend.aria.yml` snapshot shows it.
