# Charts of today

After the trend on a phone, and in the row under the map on a wide screen, a bar chart compares today's Region Heat Index of the six Regions (`ดัชนีความร้อนเฉลี่ยรายภาค`, under it `วันนี้ (°C)`, #95), in the order เหนือ กลาง อีสาน ตะวันออก ตะวันตก ใต้. The bars start at 0 and have the colour of their Risk Level on the map, with the value over each bar. A Region where fewer than half of the Provinces have a reading has no value: it shows `ไม่มีข้อมูล` in place of a bar. The picture is `aria-hidden`, and a visually hidden table gives a screen reader each Region's value and level.

Next to it, or after it on a phone, a second bar chart shows how many Provinces are at each level (`จำนวนจังหวัดจำแนกตามระดับความเสี่ยง`, under it `วันนี้ (จังหวัด)`, #96), from ปกติ to อันตรายมาก, 0 included. Provinces without a reading are in no bar: the line `ไม่มีข้อมูล N จังหวัด` under the chart counts them, and is absent when every Province has one. The bars and that line add up to 77. When no Province has a reading the card says only `ไม่มีข้อมูล`. It has a hidden table too.

## Sub-features

- `region-bars` draws one `.bar[data-level]` per Region with a value, as high as its value from 0.
- `region-half` leaves a Region without a bar when fewer than half of its Provinces have a reading: at least 5 in เหนือ, 11 in กลาง, 10 in อีสาน, 4 in ตะวันออก, 3 in ตะวันตก and 7 in ใต้.
- `region-table` holds the rows `<Region> <value> °C <level>`, or `<Region> — ไม่มีข้อมูล`.
- `count-bars` draws one `.bar[data-level]` per level, with the count above it.
- `count-note` is the line `ไม่มีข้อมูล N จังหวัด`, only when N is not 0.
- `count-table` holds the rows `<level> <count>`.
- `chart-labels` keeps every label and value inside its own bar's column, also at 320 px, where ตะวันออก, อันตรายมาก and ไม่มีข้อมูล break over two lines.
- `chart-image` shows both charts on the Dashboard Image.

## How to get to it (user POV)

- Open `/` and scroll past the trend on a phone. At 1280 px the charts are under the map, beside the ranking (see `layout.md`).

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`), and a run launched with `--scenario regions`.

- **Every level, and a Region without a value.** Run `C launch --run regions --scenario regions`, then `C drive charts --run regions`. `ok: true`, both of `pinned` are `true`, and `regions` is `เหนือ 24.6 °C ปกติ`, `กลาง 59.5 °C อันตรายมาก`, `อีสาน 30.7 °C เฝ้าระวัง`, `ตะวันออก 46.8 °C อันตราย`, `ตะวันตก — ไม่มีข้อมูล`, `ใต้ 38.2 °C เตือนภัย`: only two of the five Provinces of ตะวันตก answered. `counts` is `ปกติ 9`, `เฝ้าระวัง 20`, `เตือนภัย 16`, `อันตราย 7`, `อันตรายมาก 22`, `ไม่มีข้อมูล 3 จังหวัด`. Repeat with `--browser firefox` and at `--viewport 320x800`, `360x800` and `1024x900`, and look at `regions.png` and `counts.png`.
- **A mean over Provinces that differ.** Run `C drive charts --run <baseline>`. Both of `pinned` are `true`, and the values are 36.7, 39.2, 37.8, 39.4, 38.2 and 38.2, all `เตือนภัย` (`expectedRegions` in `tests/e2e/scenario.ts`). The counts are 1, 1, 72, 1 and 1, with `ไม่มีข้อมูล 1 จังหวัด`.
- **Every Province with data.** Run `C drive charts` on a `full` run. `counts` has `เตือนภัย 77`, four levels at 0 and no line under the chart.
- **No data.** Run `C drive charts` on an `empty` run. All six rows end with `— ไม่มีข้อมูล`, and `regions.png` has the axis at 0 and no bar. `counts` is only `ไม่มีข้อมูล`.
- **Dashboard Image.** Run `C image --run <baseline>` and look at the JPG: both charts are under the map, beside the ranking.
- **Proof.** `regions.png`, `counts.png` and `charts.aria.yml` with `result.json` in `evidence/charts-<browser>-<viewport>/`.

## Gotchas

- `src/lib/server/dashboard.test.ts` covers the edge of half for every Region and the rounding after the mean. This recipe shows what a reader sees.
- The chart has the colours of the Risk Levels, so on most days several bars have the same colour. That is right: the colour says the level, not the Region.
