# Chart of the Regions

After the trend on a phone, under the map on a tablet and beside it on a wide screen, a bar chart compares today's Region Heat Index of the six Regions (`ดัชนีความร้อนสูงสุดเฉลี่ยรายภาค`, and beside it `วันนี้ (°C)`, #95), in the order เหนือ กลาง อีสาน ตะวันออก ตะวันตก ใต้. The bars start at 0 and have the colour of their Risk Level on the map, with the value over each bar. A Region where fewer than half of the Provinces have a reading has no value: it shows `ไม่มีข้อมูล` in place of a bar. The picture is `aria-hidden`, and a visually hidden table gives a screen reader each Region's value and level. The chart of the Provinces at each level is gone since #114. The level cards show those numbers (see `national-cards.md`).

## Sub-features

- `region-bars` draws one `.bar[data-level]` per Region with a value, as high as its value from 0.
- `region-half` leaves a Region without a bar when fewer than half of its Provinces have a reading: at least 5 in เหนือ, 11 in กลาง, 10 in อีสาน, 4 in ตะวันออก, 3 in ตะวันตก and 7 in ใต้.
- `region-table` holds the rows `<Region> <value> °C <level>`, or `<Region> — ไม่มีข้อมูล`.
- `chart-labels` keeps every label and value inside its own bar's column, also at 320 px, where ตะวันออก and ไม่มีข้อมูล break over two lines.
- `chart-image` shows the chart on the Dashboard Image.

## How to get to it (user POV)

- Open `/` and scroll past the trend on a phone. From 761 px the chart is beside the ranking (see `layout.md`).

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`), and a run launched with `--scenario regions`.

- **Every level, and a Region without a value.** Run `C launch --run regions --scenario regions`, then `C drive charts --run regions`. `ok: true`, `pinned: true`, and `regions` is `เหนือ 24.6 °C ปกติ`, `กลาง 59.5 °C อันตรายมาก`, `อีสาน 30.7 °C เฝ้าระวัง`, `ตะวันออก 46.8 °C อันตราย`, `ตะวันตก — ไม่มีข้อมูล`, `ใต้ 38.2 °C เตือนภัย`: only two of the five Provinces of ตะวันตก answered. Repeat with `--browser firefox` and at `--viewport 320x800`, `360x800` and `1180x900`, and look at `regions.png`.
- **A mean over Provinces that differ.** Run `C drive charts --run <baseline>`. `pinned: true`, and the values are 36.7, 39.2, 37.8, 39.4, 38.2 and 38.2, all `เตือนภัย` (`expectedRegions` in `tests/e2e/scenario.ts`).
- **No data.** Run `C drive charts` on an `empty` run. All six rows end with `— ไม่มีข้อมูล`, and `regions.png` has the axis at 0 and no bar.
- **Dashboard Image.** Run `C image --run <baseline>` and look at the JPG: the chart is between the map and the ranking.
- **Proof.** `regions.png` and `charts.aria.yml` with `result.json` in `evidence/charts-<browser>-<viewport>/`.

## Gotchas

- `src/lib/server/dashboard.test.ts` covers the edge of half for every Region and the rounding after the mean. This recipe shows what a reader sees.
- The chart has the colours of the Risk Levels, so on most days several bars have the same colour. That is right: the colour says the level, not the Region.
