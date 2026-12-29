# National cards

Under the page's name, a line gives the Data Time, the latest hour whose fetch got at least 67 of the 77 Points, over all its attempts (`ข้อมูล ณ วันที่ 13 ธ.ค. 2569 เวลา 06.00 น.`, Asia/Bangkok, Buddhist era). The line has the same form whatever the day of the Data Time, and there is no line when no hour ever got 67 Points. Then come six cards for today (#114). Four level cards count the Provinces at each Risk Level, always in the order อันตรายมาก, อันตราย, เตือนภัย, เฝ้าระวัง, 0 included. The averages card has the mean highest temperature and the National Heat Index with its Risk Level badge, both over the Provinces with a reading. The hottest card has the first Province of the ranking, in the colours of its level: its name, `และอีก N จังหวัด` when others tie, its Heat Index, its badge and its highest temperature. With no reading today every card shows `—` and `ไม่มีข้อมูล`, never a count of 0, and the level cards and the hottest card are grey. No card counts the Provinces at ปกติ or without data. The values of the next days are on the trend chart (see `trend.md`).

A Province counts on a day only when its Point was fetched in the last 24 hours and holds every hour from 10:00 to 18:00 of that day. Every badge names its level in text.

## Sub-features

- `data-time` shows the Data Time under the page's name, also when no Province has a reading today or every Point has expired, and nothing before any hour got 67 Points.
- `level-cards` shows the number of Provinces at each of the four Risk Levels, equal to the Provinces the map colours at that level.
- `averages-card` shows today's mean highest temperature and National Heat Index with its badge.
- `hottest-card` names the first Province of the ranking and how many others have its value.
- `hottest-card-normal` has the colours of ปกติ when no Province reaches a Risk Level, and the four level cards read 0.
- `today-short` shows the cards as `—` and `ไม่มีข้อมูล`, with the data time and without the banner, when every Province's day lacks an hour.
- `no-data-cards` shows `—` and `ไม่มีข้อมูล` on every card when no Point has an unexpired forecast.
- `badge-text` gives every badge a level name, never colour alone.

## How to get to it (user POV)

- Open `/`. On a phone the level cards sit between the heading and the map, two by two, and the other two cards come after the map. On a tablet the level cards are in one row on top. On a wide screen they are in one row beside the map, with the other two cards under the first of them (see `layout.md`).

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`) unless a journey names another.

- **Today.** Run `C drive cards --run <id>`. `ok: true` and `pinned: true`. `shown.stamp` is `ข้อมูล ณ วันที่ 13 ธ.ค. 2569 เวลา 06.00 น.`, `shown.levels` is `ระดับอันตรายมาก 1 จังหวัด`, `ระดับอันตราย 1 จังหวัด`, `ระดับเตือนภัย 72 จังหวัด`, `ระดับเฝ้าระวัง 1 จังหวัด`, `shown.averages` is `ค่าสูงสุดเฉลี่ยของทั้งประเทศ อุณหภูมิสูงสุดเฉลี่ย 33.9 °C ดัชนีความร้อนสูงสุดเฉลี่ย 38.3 °C เตือนภัย`, and `shown.hottest` is `จังหวัดที่มีค่าดัชนีความร้อนสูงสุด กรุงเทพมหานคร 59.5 °C อันตรายมาก อุณหภูมิสูงสุด 35.8 °C`. The values are pinned in `tests/e2e/scenario.ts`. Repeat with `--browser firefox` and `--viewport 360x800`.
- **One level only, and a tie.** Run `C drive cards` on a `full` run, where every Province is at เตือนภัย. `pinned: true`: the counts are 0, 0, 77 and 0, and the hottest card reads `กรุงเทพมหานคร และอีก 76 จังหวัด 38.2 °C เตือนภัย`.
- **Every level.** Run it on a `regions` run. `pinned: true`: the counts are 22, 7, 16 and 20.
- **No Province at a Risk Level.** Run `C launch --run cool --scenario cool`, then `C drive cards --run cool`. `pinned: true`: the four counts are 0, and the hottest card reads `กรุงเทพมหานคร และอีก 76 จังหวัด 24.6 °C ปกติ`, in pale blue in `cards.png`.
- **Every Province short today.** Run `C launch --run today --scenario short-today`, then `C drive cards --run today`. `pinned: true`: the stamp keeps its 06:00 and every card reads `—` with `ไม่มีข้อมูล`. `C drive page --run today` shows `alerts: []`, `C drive map --run today` tallies 77 `no-data`, `C drive trend --run today` has values for tomorrow and the day after, and `C drive health --run today` answers 503 with `["missing-provinces"]`.
- **No data.** Run `C launch --run all-fail --scenario all-fail` (or `--scenario empty`), then `C drive cards --run all-fail`. `pinned: true`: `shown.stamp` is null and every card reads `—` with `ไม่มีข้อมูล`.
- **Badges.** Every recipe run checks each `.badge` text against the six level labels and lists any other text in `mismatches`.
- **Proof.** `cards.png` (the whole `main`) and `cards.aria.yml` with `result.json` in `evidence/cards-<browser>-<viewport>/`.

## Gotchas

- The pins hold while the server's day is 2026-12-13 and the latest fetch ran in the 06:00 slot that day (Asia/Bangkok). A `--now` on another day changes the values, and another `--fetch-at` changes the stamp, so the recipe reports mismatches. `--live-clock` changes both.
- The means leave out a Province with no reading (Narathiwat in `e2e`), so the e2e values are over 76 Provinces. A Province whose day lacks any hour from 10:00 to 18:00 is left out the same way (Chonburi in `short-days`). `loadDashboard` tests in `src/lib/server/dashboard.test.ts` cover the rounding after averaging; the recipe is the user-facing complement.
- The highest temperature on the hottest card may be of another hour than the Heat Index.
