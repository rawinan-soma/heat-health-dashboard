# Layout, advice and footer

The page follows #114. On a phone (760 px or less) every part stacks in one column in reading order: the name and data time, the four level cards two by two, the map with its legend under it, the averages card, the hottest card, the Province Ranking, the trend, the chart of the Regions, the Department of Health advice as one card per level, and the footer. On a wide screen (1180 px or more) the map is on the left, three rows high, with about 41% of the width. On its right the four level cards are in one row. Under them the averages card stands over the hottest card, both as wide as the first level card, with the trend beside them, just as high. The third row beside the map has the chart of the Regions and the ranking, equally wide. Then come the advice as a table and the footer, each at full width. Between the two widths the level cards are in one row on top, the map is beside the averages card, the hottest card and the trend, and under them the chart of the Regions is beside the ranking. The legend is under the map at every width, with the note about the shade under it. `FORECAST_DAYS` changes nothing in the grid. The fetch-failed bar, when it shows, is above everything at full width. The footer has the lines of #14 and the emergency text of #112 as text, with no link anywhere on the page except the Dashboard Image download in the header (`dashboard-image.md`), and the emergency text, three lines that end with "โทร 1669", is no button or `tel:` link. A tooltip near the map's top, left, right or bottom edge stays inside the map.

## Sub-features

- `phone-order` stacks the parts in the order of #114 at every phone width (360 and 430 px are checked), with the four level cards two by two, the legend under the map and no sideways scroll.
- `tablet-grid` places the parts on two columns from 761 to 1179 px.
- `wide-grid` places the parts on the wide grid from 1180 px, with the legend under the map.
- `fewer-days` keeps the same grid with `FORECAST_DAYS` 0 or 1, with no hole.
- `advice-table` shows the advice as a table with a row per level, lowest first, on a screen wider than 760 px.
- `advice-cards` shows the same advice as one card per level at 760 px or less.
- `footer` shows every footer line of #14, the emergency text on three lines, and no "แหล่งข้อมูลอุตุนิยมวิทยา" line.
- `no-links` keeps the page free of links, including a `tel:` link on 1669.
- `tooltip-edges` keeps the tooltip of a Province at the map's edges inside the map.

## How to get to it (user POV)

- Open `/` on a phone or a narrow window and scroll down: the parts come in the order above, and the advice and the footer are last.
- Open `/` on a desktop window at least 1180 px wide: the map is on the left and the advice table runs across the page under the grid.
- Click Chiang Rai at the top of the map: its tooltip opens under it, inside the map.

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`). The fetch-failed bar needs a run with `--scenario all-fail`.

- **Phone.** Run `C drive layout --run <id> --viewport 360x800`. `ok: true`, `adviceForm: "cards"`, `overflowX: false`, `links: 0`, every `tooltips[].inside` true and `problems` empty. Repeat with `--browser firefox`.
- **Wide screen.** Run `C drive layout --run <id>` (1280x900). `ok: true` and `adviceForm: "table"`. Repeat with `--browser firefox`.
- **Wide phone.** Run `C drive layout --run <id> --viewport 430x932`. The order is that of 360 px.
- **Tablet.** Run `C drive layout --run <id> --viewport 900x1000`. The recipe checks the two-column grid: the level cards on top, the map beside the other two cards and the trend, the chart of the Regions beside the ranking, then the advice and the footer. Repeat at `1179x900` and `1180x900`, the two sides of the breakpoint.
- **Fewer days.** Run `C launch --run none --forecast-days 0`, then `C drive layout --run none` at 1280x900, 900x1000 and 360x800. `problems` is empty at each. Repeat with `--forecast-days 1`.
- **Fetch-failed bar.** Run `C launch --run fail --scenario all-fail`, then `C drive layout --run fail --viewport 360x800` and `C drive page --run fail`. The bar is the first thing in `page.png`, at full width, and `alerts` holds its text.
- **Proof.** `layout.png` (full page), `advice.png`, `footer.png`, `tooltip-edge-<code>.png` and `layout.aria.yml` with `result.json` in `evidence/layout-<browser>-<viewport>/`.

## Gotchas

- The rules and expectations live in `tests/e2e/page-layout.ts` and the breakpoints in `src/lib/breakpoints.ts`, which both `tests/e2e/layout.test.ts` and this recipe import. The recipe repeats the e2e journeys on purpose, to capture screenshots on a live run. Change a rule there once, never in the recipe alone.
- The expected advice text and footer lines are in the same file. The advice is the Department of Health's, word for word: the owner's mockup, and #112 for one เตือนภัย text. The advice to drink water at the start of the public's เตือนภัย, อันตราย and อันตรายมาก texts is the owner's own wording. A failing comparison means the page changed the text. Fix the page, not the expectation, unless the owner changed the text.
- The edge Provinces are `57` (Chiang Rai), `58` (Mae Hong Son), `34` (Ubon Ratchathani) and `96` (Narathiwat, no data in `e2e`). The recipe clicks each with a mouse, which pins the tooltip, then presses Escape.
- The colours and their contrast are not checked here. `src/lib/design.test.ts` checks them against `DESIGN.md`.
