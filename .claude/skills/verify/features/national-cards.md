# National cards

Under the heading, a line says which day the values forecast and gives the Data Time, the latest hour whose fetch got at least 67 of the 77 Points, over all its attempts (`คาดการณ์สูงสุดวันนี้ 13 ธ.ค. 2569 (ข้อมูล ณ 06.00 น.)`, Asia/Bangkok, Buddhist era). When the Data Time is on another day, its date comes before the time (`(ข้อมูล ณ 13 ธ.ค. 06.00 น.)`). With no reading today the line claims nothing about today (`ข้อมูล ณ 12 ธ.ค. 2569 06.00 น.`). Below it are four cards for today (#112). The averages card has the national highest temperature and the National Heat Index with its Risk Level badge, both the mean over the Provinces with a reading. The hottest card has the first Province of the ranking with its value and badge, in the colours of its level, and `และอีก N จังหวัด` when others tie. The last two count the Provinces at the two highest Risk Levels present today, higher first. With only one level present its neighbour shows 0, and ปกติ never has a card. Then one forecast card per day after today, as many as `FORECAST_DAYS` (0 to 2, default 2), each with the National Heat Index of that day and its badge. A Province counts on a day only when its Point was fetched in the last 24 hours and holds every hour from 10:00 to 18:00 of that day. Tomorrow it also counts as a Partial Day when its hours stop before 18:00 with none missing in between; the card then shows its value and badge with `ข้อมูลถึง HH:00 น.`, the earliest last hour among the Provinces (ADR 0007). The day after tomorrow comes from WeatherAPI alone (#87), each Point until 24 hours after its own fetch, and its card always ends with `ที่มา: WeatherAPI.com`, with a value or without; TMD never fills it. A day with no Province that counts shows `—` and `ไม่มีข้อมูล`. Every badge names its level in text.

## Sub-features

- `data-time` shows the day forecast and the Data Time under the heading, and nothing before any hour got 67 Points. It stays after every Point has expired.
- `averages-card` shows today's mean highest temperature and National Heat Index with its badge.
- `hottest-card` names the first Province of the ranking and how many others have its value.
- `level-cards` shows the number of Provinces at the two highest levels present, equal to the Provinces the map colours at that level.
- `forecast-cards` shows one card per configured day, headed `พรุ่งนี้` with the date for tomorrow, and the date alone (such as `15 ธ.ค.`) for each later day.
- `forecast-days-refused` stops the server at start when `FORECAST_DAYS` is above 2.
- `forecast-source` names WeatherAPI.com on the card of the day after tomorrow, on the page and the Dashboard Image.
- `forecast-weatherapi-fails` shows that card as `—` and `ไม่มีข้อมูล` with its source while every other card keeps its value.
- `forecast-day-short` shows tomorrow with hours only to 11:00 with its value, badge and `ข้อมูลถึง 11:00 น.`, on the page and the Dashboard Image, and without the label once a fetch completes it.
- `today-short` shows today's cards as `—` and `ไม่มีข้อมูล`, with the data time and without the banner, when every Province's day lacks an hour.
- `no-data-cards` shows `—` and `ไม่มีข้อมูล` on every card when no Point has an unexpired forecast.
- `badge-text` gives every badge a level name, never colour alone.

## How to get to it (user POV)

- Open `/`. On a phone the four today cards sit between the heading and the map, two by two, also at 360 px, and the forecast comes after the ranking. On a tablet they are in one row on top. On a wide screen they are in one row beside the map, with the forecast and the trend under them (see `layout.md`).

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`, `FORECAST_DAYS` 2) unless a journey names another.

- **Today and two days.** Run `C drive cards --run <id>`. `ok: true` and `pinned: true`. `shown.stamp` is `คาดการณ์สูงสุดวันนี้ 13 ธ.ค. 2569 (ข้อมูล ณ 06.00 น.)`, `shown.averages` is `อุณหภูมิสูงสุดเฉลี่ย 33.9 °C ดัชนีความร้อนสูงสุดเฉลี่ย 38.3 °C เตือนภัย`, `shown.hottest` is `ดัชนีความร้อนสูงสุด กรุงเทพมหานคร 59.5 °C อันตรายมาก`, `shown.firstLevel` is `ระดับอันตรายมาก 1 จังหวัด`, `shown.secondLevel` is `ระดับอันตราย 1 จังหวัด`, and `shown.forecast` is `พรุ่งนี้ 14 ธ.ค. 37.3 °C เตือนภัย` and `15 ธ.ค. 36.4 °C เตือนภัย ที่มา: WeatherAPI.com` (TMD's own hours of 12-15 would read 37.3). The values are pinned in `expectedNational` in `tests/e2e/scenario.ts`. Repeat with `--browser firefox` and `--viewport 360x800`.
- **Fewer days.** Run `C launch --run one --forecast-days 1`, then `C drive cards --run one`. One forecast card, `พรุ่งนี้ 14 ธ.ค. 37.3 °C เตือนภัย`. No card names WeatherAPI. This shows N changes with configuration only.
- **More than two days refused.** `FORECAST_DAYS=3 DATABASE_PATH=:memory: PORT=<a free port> node build` exits 1 and names `FORECAST_DAYS` and the limit in its message. `tests/e2e/forecast-days.test.ts` checks the same.
- **WeatherAPI fails.** Run `C launch --run wf --scenario weatherapi-fails`, then `C drive cards --run wf`. `pinned: true`: the last card is `15 ธ.ค. — ไม่มีข้อมูล ที่มา: WeatherAPI.com` and the rest is as in the baseline run.
- **A day with data only to 11:00, then completed.** Run `C launch --run short --scenario short-days --now 2026-12-13T12:00:00Z`, then `C drive cards --run short`. `pinned: true`, and `shown.forecast` is `พรุ่งนี้ 14 ธ.ค. 36.3 °C เตือนภัย ข้อมูลถึง 11:00 น.` and `15 ธ.ค. 36.4 °C เตือนภัย ที่มา: WeatherAPI.com`. Then run `C fetch --run short --scenario full --at 2026-12-13T11:01:00Z` (the 18:00 slot) and `C drive cards --run short` again: `pinned: false`, because `full` pins no cards, so check by eye that the first card reads `พรุ่งนี้ 14 ธ.ค. 37.2 °C เตือนภัย`.
- **Every Province short today.** Run `C launch --run today --scenario short-today`, then `C drive cards --run today`. `pinned: true`: `shown.stamp` reads `ข้อมูล ณ 13 ธ.ค. 2569 06.00 น.`, which claims nothing about today, all four today cards read `—` and `ไม่มีข้อมูล`, never a count of 0, and the forecast cards have values. `C drive page --run today` shows `alerts: []`, `C drive map --run today` tallies 77 `no-data`, and `C drive health --run today` answers 503 with `["missing-provinces"]`.
- **No data.** Run `C launch --run all-fail --scenario all-fail` (or `--scenario empty`), then `C drive cards --run all-fail`. `pinned: false`, so check by eye: `shown.stamp` is null and every card reads `—` with `ไม่มีข้อมูล`.
- **One level only, and a tie.** Run `C drive cards` on a `full` run, where every Province is at เตือนภัย. `pinned: false`, so check by eye: `shown.firstLevel` is `ระดับอันตราย 0 จังหวัด`, `shown.secondLevel` is `ระดับเตือนภัย 77 จังหวัด`, and `shown.hottest` is `ดัชนีความร้อนสูงสุด กรุงเทพมหานคร และอีก 76 จังหวัด 38.2 °C เตือนภัย`. `src/lib/national-cards.test.ts` covers every other mix of levels.
- **Badges.** Every recipe run checks each `.badge` text against the six level labels and lists any other text in `mismatches`.
- **Proof.** `cards.png` (the whole `main`) and `cards.aria.yml` with `result.json` in `evidence/cards-<browser>-<viewport>/`.

## Gotchas

- The pins hold while the server's day is 2026-12-13 and the latest fetch ran in the 06:00 slot that day (Asia/Bangkok). A `--now` later on 2026-12-13 keeps them, as in the `short-days` journey. A `--now` on another day changes the values and the dates, and another `--fetch-at` changes the stamp, so the recipe reports mismatches. `--live-clock` changes both.
- The means leave out a Province with no reading (Narathiwat in `e2e`), so the e2e values are over 76 Provinces, except the day after tomorrow, which WeatherAPI gives for all 77. A Province whose day lacks any hour from 10:00 to 18:00, and is not a Partial Day, is left out the same way (Chonburi today and tomorrow in `short-days`). `loadDashboard` tests in `src/lib/server/dashboard.test.ts` cover the rounding after averaging; the recipe is the user-facing complement.
- The Province Ranking has its own feature file, `province-ranking.md`, and the trend chart has `trend.md`.
