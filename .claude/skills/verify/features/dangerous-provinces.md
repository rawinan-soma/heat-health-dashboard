# Dangerous Provinces and map interaction

On a phone under the map and the forecast, and on a wide screen under the cards, the forecast and the trend, the page lists today's Provinces at อันตรายมาก and at อันตราย, each with its Province Heat Index, hottest first. A tap, click or keyboard press on a name highlights that Province on the map and pins its tooltip there. A second press unpins it. A screen reader reads every Province's level from a hidden table beside the map, because the map SVG is `aria-hidden`.

## Sub-features

- `list-levels` shows a heading per level (`อันตรายมาก`, `อันตราย`) with the count `<n> จังหวัด`, then one button per Province (`<name> <Heat Index> °C`).
- `list-empty` shows `0 จังหวัด` and `ไม่มีจังหวัดระดับ<level>` for a level no Province reaches, and `ไม่มีข้อมูล` with no note when no Province has a reading.
- `list-highlight` outlines the chosen Province on the map (`path[data-highlighted]`), pins its tooltip (`data-pinned="true"`) at the Province's centre and sets the button's `aria-pressed`. A press on another name moves the pin. A second press on the same name unpins it.
- `map-pin-mouse` shows the tooltip on hover and pins it on a click. A pinned tooltip stays when the mouse moves on or leaves. A second click on the same Province unpins it.
- `map-pin-touch` shows the tooltip on the first tap, pins it on the second and hides it on the third.
- `keyboard` reaches the names with Tab. Enter or Space pins and unpins. Escape drops the tooltip.
- `a11y-table` holds all 77 Provinces as rows `<name> <level> <Heat Index or —> <highest temperature or —>`, the values the tooltip shows in the table named `ระดับความเสี่ยงวันนี้รายจังหวัด`.

## How to get to it (user POV)

- Open `/`. The section `จังหวัดระดับอันตรายมากและอันตราย` comes after the map and the forecast on a phone (360 px), and runs across the middle and right columns under the forecast and the trend at 1280 px (see `layout.md`).
- Press a name, or point at, click or tap a Province on the map.
- With a keyboard, press Tab until a name is focused, then Enter or Space.

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`). Run `C launch --run <id> --scenario full` for empty levels with readings, and `--scenario empty` for no data.

- **Lists.** Run `C drive provinces --run <id>`. `lines` reads `อันตรายมาก 1 จังหวัด`, `กรุงเทพมหานคร 59.5 °C`, `อันตราย 1 จังหวัด`, `ชลบุรี 46.8 °C`.
- **Highlight, pin and unpin.** Same command. Every entry of `steps` starts with `ok`: a click on the first name pins it and a second click unpins; on the map, hover shows the tooltip unpinned, a click pins it, it stays when the mouse leaves, a second click unpins it.
- **Keyboard only.** Same command. The `keyboard:` steps press Tab to the first name, Enter (pinned), Space (unpinned), then Enter and Escape (nothing shown).
- **Touch.** Same command in Chromium. The `touch:` steps tap the first listed Province three times in a 393x852 touch context: shown, pinned, hidden. Firefox skips them.
- **Screen reader.** Same command. `treeRows` is 78 (a header and 77 Provinces) and every Province has one of the six level labels in the accessibility tree. `provinces.aria.yml` is the ARIA snapshot of the page.
- **Empty level.** Run it on a `full` run. `lines` reads `อันตรายมาก 0 จังหวัด`, `ไม่มีจังหวัดระดับอันตรายมาก`, `อันตราย 0 จังหวัด`, `ไม่มีจังหวัดระดับอันตราย`. On an `empty` run it reads `อันตรายมาก ไม่มีข้อมูล`, `อันตราย ไม่มีข้อมูล`, and the steps use Bangkok on the map only.
- **A hot Province without data.** On a `short-days` run, Chonburi is as hot as Chiang Mai but its day lacks 18:00, so `lines` has `เชียงใหม่ 46.8 °C` under `อันตราย 1 จังหวัด` and no Chonburi.
- **Proof.** `list-pinned.png`, `map-pinned.png`, `keyboard-pinned.png`, `touch-pinned.png`, `provinces.aria.yml` and `result.json` in `evidence/provinces-<browser>-<viewport>/`.

## Gotchas

- The recipe loads the page with `networkidle`. A press before the page hydrates does nothing, so a recipe that presses at once can fail for that reason alone.
- Its screenshots are full-page. An element screenshot scrolls the page, and a later tap at the coordinates read before it hits another Province.
- The map's paths are not focusable, on purpose: the SVG is `aria-hidden`, and a focusable element inside it fails WCAG. Keyboard users pin a Province through the list only.
- A Province outside the two lists cannot be pinned with the keyboard. Its level is in the hidden table.
