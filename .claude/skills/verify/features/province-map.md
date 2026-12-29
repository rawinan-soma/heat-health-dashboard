# Risk Level map

The page shows a map of Thailand's 77 Provinces, each coloured by today's Risk Level from its Province Heat Index, with a legend that names the four levels and their ranges, plus pale blue for normal (ปกติ) and grey for no data. Under the legend a note says that the Heat Index is a value in the shade (#112). A choice in the card's title band zooms the map to one of the six Regions (#97).

## Sub-features

- `map-colour` gives each Province the colour of its Risk Level.
- `map-legend` lists six entries: four levels with ranges, normal and no data.
- `map-no-data` shows a Province without a reading in the no-data grey: one whose last fetch is more than 24 hours old or never came, or one whose day lacks any hour from 10:00 to 18:00.
- `map-zoom` fills the map, which keeps its size, with the chosen Region. The other Provinces stay visible but faded, and still show a tooltip. The rest of the page and the hidden table do not change. A reload goes back to `ทั่วประเทศ`.
- `map-zoom-pin` keeps the pin when the new Region has the pinned Province, and drops it otherwise. A Province outside the Region that is pinned from the ranking or its dialog brings `ทั่วประเทศ` back. One pinned on the map itself does not. A tooltip that is not pinned goes with any change of Region.

## How to get to it (user POV)

- Open `/`. The map is the section `ระดับความเสี่ยงจากความร้อนรายจังหวัด` in the page's main region. On a phone it comes after the national cards with the legend under it. On a wide screen it is the left column, two rows high, with the legend beside it (see `layout.md`).
- Choose a Region in the select named `ภาคบนแผนที่`, at the right of the map card's title band. With a keyboard, press Tab to it and use the arrow keys. The Dashboard Image has no select.

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`).

- **Colours.** Load the page and read every Province. Run `C drive map --run <id>`. `count` is 77, `mismatches` is empty (each fill equals its legend swatch, and Bangkok `10` is `extreme-danger`, Chonburi `20` `danger`, Phitsanulok `65` `warning`, Nakhon Ratchasima `30` `watch`, Chiang Mai `50` `normal`, Narathiwat `96` `no-data`). `tally` shows 72 `warning`, one of each other level.
- **Legend.** Same run. `legend` reads `อันตรายมาก ≥ 52.0 °C`, `อันตราย 42.0–51.9 °C`, `เตือนภัย 33.0–41.9 °C`, `เฝ้าระวัง 27.0–32.9 °C`, `ปกติ < 27.0 °C`, `ไม่มีข้อมูล`.
- **A day that lacks an hour.** On a `short-days` run, `C drive map` shows Chonburi `20` as `no-data` (today lacks only 18:00) and Chiang Mai `50` as `danger` (today lacks only the hours before 10:00). `C drive tooltip` reads `ชลบุรี ไม่มีข้อมูล` and `เชียงใหม่ ดัชนีความร้อน 46.8 °C ระดับ อันตราย อุณหภูมิสูงสุด 34.0 °C`.
- **Failed Provinces keep their values.** See the `chiang-mai-fails` journey in `fetch-job.md`: `C drive map` and `C drive tooltip` after it show Chiang Mai as before.
- **Zoom.** Run `C drive zoom --run <id>`, also with `--viewport 360x800` and `--browser firefox`. `mismatches` is `[]`. Look at the six `zoom-<region>.png` and at `zoom-<region>-pinned.png`, where only a line along the Province's shape marks it, with no box. On a `regions` run each Region has its own colour, so a Province in the wrong Region is easy to see.
- **Second engine.** Run `C drive map --run <id> --browser firefox`. Same result.
- **Proof.** `map.png` and `result.json` in `evidence/map-<browser>-1280x900/`.

## Gotchas

- The SVG is `aria-hidden`, so the ARIA snapshot shows the legend and the hidden table of levels, not the map. Read the map's levels from `data-level`. The table is checked by the `provinces` recipe.
- After a choice, the browser may show the tooltip of the Province now under a mouse that rests on the map. That is a new hover, not a tooltip left over. The `zoom` recipe moves the mouse away first.
- With the list closed, each arrow key in Firefox, and in Chromium on Windows and Linux, chooses at once. On the way to a Region, a pin outside a Region in between is dropped.
- Fills are compared as computed colours. A level whose legend entry is missing makes the swatch lookup fail, which is a real defect.
