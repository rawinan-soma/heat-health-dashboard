# National cards

Under the heading, the page shows when the Forecast Set on show was fetched (`ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:01 น.`, Asia/Bangkok, Buddhist era). Below it are two cards for today: the national highest temperature and the National Heat Index with its Risk Level badge, both the mean over the Provinces with a reading (`เฉลี่ยทั้งประเทศ`). Then one forecast card per day after today, as many as `FORECAST_DAYS` (default 2), each with the National Heat Index of that day and its badge. A Point's day counts only when the set holds every hour from 10:00 to 18:00 of it, and a day with no Province that counts shows `—` and `ไม่มีข้อมูล`. Every badge names its level in text.

## Sub-features

- `data-time` shows the set's fetch time under the heading, and nothing when no set is on show.
- `today-cards` shows today's mean highest temperature and National Heat Index with its badge.
- `forecast-cards` shows one card per configured day, headed `พรุ่งนี้` with the date for tomorrow, and the date alone (such as `15 ธ.ค.`) for each later day.
- `forecast-day-missing` shows a configured day that the set lacks as `—` and `ไม่มีข้อมูล`.
- `forecast-day-short` shows a day with hours only to 07:00 as `—` and `ไม่มีข้อมูล`, and its value again once a fetch completes it.
- `today-short` shows today's cards as `—` and `ไม่มีข้อมูล`, with the data time and without the banner, when every Province's day lacks an hour.
- `no-data-cards` shows `—` and `ไม่มีข้อมูล` on every card when no set is on show.
- `badge-text` gives every badge a level name, never colour alone.

## How to get to it (user POV)

- Open `/`. On a phone the cards sit between the heading and the map, the two today cards side by side, also at 360 px. On a wide screen they are in the middle column at the top, beside the map, with the forecast under them (see `layout.md`).

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`, server and fetch with `FORECAST_DAYS` 2) unless a journey names another.

- **Today and two days.** Run `C drive cards --run <id>`. `ok: true` and `pinned: true`. `shown.stamp` is `ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:01 น.`, `shown.maxTemp` is `อุณหภูมิสูงสุด 32.7 °C (เฉลี่ยทั้งประเทศ)`, `shown.heatIndex` is `ดัชนีความร้อนสูงสุด 37.8 °C (เฉลี่ยทั้งประเทศ) เตือนภัย`, and `shown.forecast` is `พรุ่งนี้ 14 ธ.ค. 38.1 °C เตือนภัย` and `15 ธ.ค. 36.6 °C เตือนภัย`. The values are pinned in `expectedNational` in `tests/e2e/scenario.ts`. Repeat with `--browser firefox` and `--viewport 360x800`.
- **Three days configured, set fetched for two.** Run `C launch --run missing --forecast-days 3 --fetch-forecast-days 2`, then `C drive cards --run missing`. The third card reads `16 ธ.ค. — ไม่มีข้อมูล`.
- **Three days.** Run `C launch --run three --forecast-days 3`, then `C drive cards --run three`. The third card reads `16 ธ.ค. 36.4 °C เตือนภัย`. This shows N changes with configuration only.
- **A day with data only to 07:00, then completed.** Run `C launch --run short --scenario short-days --now 2026-12-13T12:00:00Z`, then `C drive cards --run short`. `pinned: true`, and `shown.forecast` is `พรุ่งนี้ 14 ธ.ค. 38.2 °C เตือนภัย` and `15 ธ.ค. — ไม่มีข้อมูล`. Then run `C fetch --run short --scenario full --at 2026-12-13T11:01:00Z` (the 18:00 slot) and `C drive cards --run short` again: `pinned: false`, because `full` pins no cards, so check by eye that the second card reads `15 ธ.ค. 36.4 °C เตือนภัย`.
- **Every Province short today.** Run `C launch --run today --scenario short-today`, then `C drive cards --run today`. `pinned: true`: `shown.stamp` still reads `ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:01 น.`, both today cards read `—` and `ไม่มีข้อมูล`, and the forecast cards have values. `C drive page --run today` shows `alerts: []`, `C drive map --run today` tallies 77 `no-data`, and `C drive health --run today` answers 503 with `["missing-provinces"]`.
- **No set.** Run `C launch --run all-fail --scenario all-fail` (or `--scenario empty`), then `C drive cards --run all-fail`. `pinned: false`, so check by eye: `shown.stamp` is null and every card reads `—` with `ไม่มีข้อมูล`.
- **Badges.** Every recipe run checks each `.badge` text against the six level labels and lists any other text in `mismatches`.
- **Proof.** `cards.png` (the whole `main`) and `cards.aria.yml` with `result.json` in `evidence/cards-<browser>-<viewport>/`. `fetch-<n>.log` records the fetch's `FORECAST_DAYS`.

## Gotchas

- The server and the fetch read `FORECAST_DAYS` separately. `launch --forecast-days` sets both unless `--fetch-forecast-days` differs; `fetch --forecast-days` sets the next fetch only. The cards recipe expects a day past the latest fetch's days to show no data.
- The pins hold while the server's day is 2026-12-13 and the latest fetch ran at 06:01 that day (Asia/Bangkok). A `--now` later on 2026-12-13 keeps them, as in the `short-days` journey. A `--now` on another day changes the values and the dates, and another `--fetch-at` changes the stamp, so the recipe reports mismatches. `--live-clock` changes both.
- The means leave out a Province with no reading (Narathiwat in `e2e`), so the e2e values are over 76 Provinces. A Province whose day lacks any hour from 10:00 to 18:00 is left out the same way (Chonburi in `short-days`). `loadDashboard` tests in `src/lib/server/dashboard.test.ts` cover the rounding after averaging; the recipe is the user-facing complement.
- The dangerous-Province lists have their own feature file, `dangerous-provinces.md`, and the trend chart has `trend.md`.
