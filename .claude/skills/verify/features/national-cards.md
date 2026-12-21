# National cards

Under the heading, the page shows the Data Time: the latest hour whose fetch got at least 67 of the 77 Points, over all its attempts (`ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:00 น.`, Asia/Bangkok, Buddhist era). Below it are two cards for today: the national highest temperature and the National Heat Index with its Risk Level badge, both the mean over the Provinces with a reading (`เฉลี่ยทั้งประเทศ`). Then one forecast card per day after today, as many as `FORECAST_DAYS` (0 to 2, default 2), each with the National Heat Index of that day and its badge. A Province counts on a day only when its Point was fetched in the last 24 hours and holds every hour from 10:00 to 18:00 of that day. On a forecast day it also counts as a Partial Day when its hours stop before 18:00 with none missing in between; the card then shows its value and badge with `ข้อมูลถึง HH:00 น.`, the earliest last hour among the Provinces (ADR 0007). A day with no Province that counts shows `—` and `ไม่มีข้อมูล`. Every badge names its level in text.

## Sub-features

- `data-time` shows the Data Time under the heading, and nothing before any hour got 67 Points. It stays after every Point has expired.
- `today-cards` shows today's mean highest temperature and National Heat Index with its badge.
- `forecast-cards` shows one card per configured day, headed `พรุ่งนี้` with the date for tomorrow, and the date alone (such as `15 ธ.ค.`) for each later day.
- `forecast-days-refused` stops the server at start when `FORECAST_DAYS` is above 2.
- `forecast-day-short` shows a forecast day with hours only to 07:00 with its value, badge and `ข้อมูลถึง 07:00 น.`, on the page and the Dashboard Image, and without the label once a fetch completes it.
- `today-short` shows today's cards as `—` and `ไม่มีข้อมูล`, with the data time and without the banner, when every Province's day lacks an hour.
- `no-data-cards` shows `—` and `ไม่มีข้อมูล` on every card when no Point has an unexpired forecast.
- `badge-text` gives every badge a level name, never colour alone.

## How to get to it (user POV)

- Open `/`. On a phone the cards sit between the heading and the map, the two today cards side by side, also at 360 px. On a wide screen they are in the middle column at the top, beside the map, with the forecast under them (see `layout.md`).

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`, `FORECAST_DAYS` 2) unless a journey names another.

- **Today and two days.** Run `C drive cards --run <id>`. `ok: true` and `pinned: true`. `shown.stamp` is `ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:00 น.`, `shown.maxTemp` is `อุณหภูมิสูงสุด 33.9 °C (เฉลี่ยทั้งประเทศ)`, `shown.heatIndex` is `ดัชนีความร้อนสูงสุด 38.3 °C (เฉลี่ยทั้งประเทศ) เตือนภัย`, and `shown.forecast` is `พรุ่งนี้ 14 ธ.ค. 37.3 °C เตือนภัย` and `15 ธ.ค. 37.3 °C เตือนภัย`. The values are pinned in `expectedNational` in `tests/e2e/scenario.ts`. Repeat with `--browser firefox` and `--viewport 360x800`.
- **Fewer days.** Run `C launch --run one --forecast-days 1`, then `C drive cards --run one`. One forecast card, `พรุ่งนี้ 14 ธ.ค. 37.3 °C เตือนภัย`. This shows N changes with configuration only.
- **More than two days refused.** `FORECAST_DAYS=3 DATABASE_PATH=:memory: PORT=<a free port> node build` exits 1 and names `FORECAST_DAYS` and the limit in its message. `tests/e2e/forecast-days.test.ts` checks the same.
- **A day with data only to 07:00, then completed.** Run `C launch --run short --scenario short-days --now 2026-12-13T12:00:00Z`, then `C drive cards --run short`. `pinned: true`, and `shown.forecast` is `พรุ่งนี้ 14 ธ.ค. 37.3 °C เตือนภัย` and `15 ธ.ค. 35.5 °C เตือนภัย ข้อมูลถึง 07:00 น.`. Then run `C fetch --run short --scenario full --at 2026-12-13T11:01:00Z` (the 18:00 slot) and `C drive cards --run short` again: `pinned: false`, because `full` pins no cards, so check by eye that the second card reads `15 ธ.ค. 37.3 °C เตือนภัย`.
- **Every Province short today.** Run `C launch --run today --scenario short-today`, then `C drive cards --run today`. `pinned: true`: `shown.stamp` still reads `ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:00 น.`, both today cards read `—` and `ไม่มีข้อมูล`, and the forecast cards have values. `C drive page --run today` shows `alerts: []`, `C drive map --run today` tallies 77 `no-data`, and `C drive health --run today` answers 503 with `["missing-provinces"]`.
- **No data.** Run `C launch --run all-fail --scenario all-fail` (or `--scenario empty`), then `C drive cards --run all-fail`. `pinned: false`, so check by eye: `shown.stamp` is null and every card reads `—` with `ไม่มีข้อมูล`.
- **Badges.** Every recipe run checks each `.badge` text against the six level labels and lists any other text in `mismatches`.
- **Proof.** `cards.png` (the whole `main`) and `cards.aria.yml` with `result.json` in `evidence/cards-<browser>-<viewport>/`.

## Gotchas

- The pins hold while the server's day is 2026-12-13 and the latest fetch ran in the 06:00 slot that day (Asia/Bangkok). A `--now` later on 2026-12-13 keeps them, as in the `short-days` journey. A `--now` on another day changes the values and the dates, and another `--fetch-at` changes the stamp, so the recipe reports mismatches. `--live-clock` changes both.
- The means leave out a Province with no reading (Narathiwat in `e2e`), so the e2e values are over 76 Provinces. A Province whose day lacks any hour from 10:00 to 18:00, and is not a Partial Day, is left out the same way (Chonburi today and tomorrow in `short-days`). `loadDashboard` tests in `src/lib/server/dashboard.test.ts` cover the rounding after averaging; the recipe is the user-facing complement.
- The dangerous-Province lists have their own feature file, `dangerous-provinces.md`, and the trend chart has `trend.md`.
