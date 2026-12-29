# Province Ranking and map interaction

After the two cards under the map on a phone, and beside the chart of the Regions on a wider screen, the page shows today's five hottest Provinces as a table: rank, name, Province Heat Index and Risk Level badge, hottest first, whatever their Risk Level (#93, #114). A tap, click or keyboard press on a name highlights that Province on the map and pins its tooltip there. A second press unpins it. A screen reader reads every Province's level from a hidden table beside the map, because the map SVG is `aria-hidden`.

## Sub-features

- `ranking-rows` shows the first five Provinces with a reading, one row each (`<rank> <name> <Heat Index> °C <level>`). Provinces with the same shown value keep Province order.
- `ranking-short` shows only the Provinces with a reading when fewer than five have one.
- `ranking-empty` shows `ไม่มีข้อมูล` and no table or hint when no Province has a reading.
- `ranking-dialog` opens from the button `ดูเพิ่มเติม` under the table (#94). It lists all 77 Provinces: the whole ranking, then those without a reading as `— <name> — ไม่มีข้อมูล`, in Province order. It scrolls inside, and the page behind does not. The button is absent when no Province has a reading, and on the Dashboard Image.
- `ranking-dialog-pin` closes the dialog and pins the chosen Province. One that is already pinned stays pinned.
- `ranking-dialog-close` closes it with `ปิด`, Escape or a press on the backdrop and returns the focus to `ดูเพิ่มเติม`. Each keeps the pin on the map. After that Escape, the next one drops it.
- `ranking-highlight` outlines the chosen Province on the map (`path[data-highlighted]`), pins its tooltip (`data-pinned="true"`) at the Province's centre and sets the button's `aria-pressed`. A press on another name moves the pin. A second press on the same name unpins it.
- `map-pin-mouse` shows the tooltip on hover and pins it on a click. A pinned tooltip stays when the mouse moves on or leaves. A second click on the same Province unpins it.
- `map-pin-touch` shows the tooltip on the first tap, pins it on the second and hides it on the third.
- `keyboard` reaches the names with Tab. Enter or Space pins and unpins. Escape drops the tooltip.
- `a11y-table` holds all 77 Provinces as rows `<name> <level> <Heat Index or —> <highest temperature or —>`, the values the tooltip shows in the table named `ระดับความเสี่ยงวันนี้รายจังหวัด`.

## How to get to it (user POV)

- Open `/`. The section `5 จังหวัดที่มีดัชนีความร้อนสูงสุด` comes after the hottest card on a phone (360 px), and beside the chart of the Regions from 761 px (see `layout.md`).
- Press a name, or point at, click or tap a Province on the map.
- With a keyboard, press Tab until a name is focused, then Enter or Space.

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`). Launch with `--scenario three-provinces` for fewer than five rows, and `--scenario empty` for no data.

- **Rows.** Run `C drive provinces --run <id>`. `lines` has five rows, from `1 กรุงเทพมหานคร 59.5 °C อันตรายมาก` and `2 ชลบุรี 46.8 °C อันตราย`. The rest are pinned in `expectedRanking` in `tests/e2e/scenario.ts`.
- **Every Province.** Run `C drive dialog --run <id>`, also with `--browser firefox` and `--viewport 360x800`. `ranked` is 76 and `missing` 1 on the baseline, 66 and 11 on a `many-missing` run, 3 and 74 on a `three-provinces` run. `problems` and `violations` are `[]`. On an `empty` run `button` is false. The recipe closes the dialog with a Province, Escape and the backdrop. Look at `dialog.png` and `dialog-end.png`.
- **Highlight, pin and unpin.** Run `C drive provinces --run <id>`. Every entry of `steps` starts with `ok`: a click on the first name pins it and a second click unpins; on the map, hover shows the tooltip unpinned, a click pins it, it stays when the mouse leaves, a second click unpins it.
- **Keyboard only.** Same command. The `keyboard:` steps press Tab to the first name, Enter (pinned), Space (unpinned), then Enter and Escape (nothing shown).
- **Touch.** Same command in Chromium. The `touch:` steps tap the first Province of the ranking three times in a 393x852 touch context: shown, pinned, hidden. Firefox skips them.
- **Screen reader.** Same command. `treeRows` is 78 (a header and 77 Provinces) and every Province has one of the six level labels in the accessibility tree. `provinces.aria.yml` is the ARIA snapshot of the page.
- **No dangerous Province.** Run it on a `full` run, where every Province has the same reading. `lines` has the first five Provinces in Province order, all at `เตือนภัย`.
- **Fewer than five.** Run it on a `three-provinces` run. `lines` has three rows.
- **No data.** Run it on an `empty` run. `lines` is `ไม่มีข้อมูล`, and the steps use Bangkok on the map only.
- **A hot Province without data.** On a `short-days` run, Chonburi is as hot as Chiang Mai but its day lacks 18:00, so `lines` starts with `1 เชียงใหม่ 46.8 °C อันตราย` and has no Chonburi.
- **Proof.** `ranking-pinned.png`, `map-pinned.png`, `keyboard-pinned.png`, `touch-pinned.png`, `provinces.aria.yml` and `result.json` in `evidence/provinces-<browser>-<viewport>/`.

## Gotchas

- The recipe loads the page with `networkidle`. A press before the page hydrates does nothing, so a recipe that presses at once can fail for that reason alone.
- Its screenshots are full-page. An element screenshot scrolls the page, and a later tap at the coordinates read before it hits another Province.
- The map's paths are not focusable, on purpose: the SVG is `aria-hidden`, and a focusable element inside it fails WCAG. Keyboard users pin a Province through the ranking only.
- A Province that is not among the five is pinned with the keyboard through the dialog.
- The dialog is in the page only while it is open, so its rows never count among those of the ranking.
