# Risk Level map

The page shows a map of Thailand's 77 Provinces, each coloured by today's Risk Level from its Province Heat Index, with a legend that names the four levels and their ranges, plus grey for normal and for no data.

## Sub-features

- `map-colour` gives each Province the colour of its Risk Level.
- `map-legend` lists six entries: four levels with ranges, normal and no data.
- `map-no-data` shows a Province without a reading in the no-data grey: one whose last fetch is more than 24 hours old or never came, or one whose day lacks any hour from 10:00 to 18:00.

## How to get to it (user POV)

- Open `/`. The map is the section `ระดับความเสี่ยงจากความร้อนรายจังหวัด` in the page's main region. On a phone it comes after the national cards with the legend under it. On a wide screen it is the left column, three rows high, with the legend beside it (see `layout.md`).

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`).

- **Colours.** Load the page and read every Province. Run `C drive map --run <id>`. `count` is 77, `mismatches` is empty (each fill equals its legend swatch, and Bangkok `10` is `extreme-danger`, Chonburi `20` `danger`, Phitsanulok `65` `warning`, Nakhon Ratchasima `30` `watch`, Chiang Mai `50` `normal`, Narathiwat `96` `no-data`). `tally` shows 72 `warning`, one of each other level.
- **Legend.** Same run. `legend` reads `อันตรายมาก ≥ 52.0 °C`, `อันตราย 42.0–51.9 °C`, `เตือนภัย 33.0–41.9 °C`, `เฝ้าระวัง 27.0–32.9 °C`, `ปกติ < 27.0 °C`, `ไม่มีข้อมูล`.
- **A day that lacks an hour.** On a `short-days` run, `C drive map` shows Chonburi `20` as `no-data` (today lacks only 18:00) and Chiang Mai `50` as `danger` (today lacks only the hours before 10:00). `C drive tooltip` reads `ชลบุรี ไม่มีข้อมูล` and `เชียงใหม่ ดัชนีความร้อน 46.8 °C ระดับ อันตราย อุณหภูมิสูงสุด 34.0 °C`.
- **Failed Provinces keep their values.** See the `chiang-mai-fails` journey in `fetch-job.md`: `C drive map` and `C drive tooltip` after it show Chiang Mai as before.
- **Second engine.** Run `C drive map --run <id> --browser firefox`. Same result.
- **Proof.** `map.png` and `result.json` in `evidence/map-<browser>-1280x900/`.

## Gotchas

- The SVG is `aria-hidden`, so the ARIA snapshot shows the legend and the hidden table of levels, not the map. Read the map's levels from `data-level`. The table is checked by the `provinces` recipe.
- Fills are compared as computed colours. A level whose legend entry is missing makes the swatch lookup fail, which is a real defect.
