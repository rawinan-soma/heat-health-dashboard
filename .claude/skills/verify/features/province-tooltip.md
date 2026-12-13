# Province tooltip

Pointing at or tapping a Province opens a tooltip with the Province's name, its Province Heat Index, its Risk Level label and its highest temperature today, or `ไม่มีข้อมูล` when it has no reading.

## Sub-features

- `tooltip-reading` shows name, `ดัชนีความร้อน`, `ระดับ` and `อุณหภูมิสูงสุด` with one decimal.
- `tooltip-no-data` shows the name and `ไม่มีข้อมูล`.
- `tooltip-mouse-leave` hides the tooltip when the mouse leaves the Province.

## How to get to it (user POV)

- Move the mouse over a Province on the map.
- Tap a Province on a touch screen.

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`).

- **Readings.** Click inside each pinned Province. Run `C drive tooltip --run <id>`. Every entry has `ok: true`. Bangkok reads `กรุงเทพมหานคร ดัชนีความร้อน 59.5 °C ระดับ อันตรายมาก อุณหภูมิสูงสุด 35.8 °C`.
- **No data.** Same run. Narathiwat `96` reads `นราธิวาส ไม่มีข้อมูล`.
- **Any Province.** Run `C drive tooltip --run <id> 57 83`. The text is recorded. Codes outside `expectedProvinces` have no expected text, so check the values against the page's legend ranges yourself.
- **Proof.** `tooltip-<code>.png` per Province and `result.json` in `evidence/tooltip-<browser>-1280x900/`.

## Gotchas

- Click a point inside the shape (the recipe does this through `pointInsideProvince`). The centre of a Province's box can fall outside it or on a neighbour.
- Pinning a tooltip by tapping twice is not built yet (#21). Do not report it as verified.
- `tooltip-mouse-leave` has no recipe yet. Add one before claiming it.
