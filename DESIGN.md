# Design system

The look of the Heat Health Dashboard, from variant A of the layout prototype (#7) and the owner's mockup. Spec #14 and ticket #22 set the rules. This file sets the values.

The page is light only: there is no dark mode.

## Type

- **Font**: Kanit on the whole page, self-hosted from `@fontsource/kanit`, Thai and Latin subsets only, weights 400 (text) and 600 (headings, values, level names). There is no request to a font service. The font's licence (SIL OFL 1.1) is served with it at `/licenses/kanit-OFL.txt`.
- **Numbers**: tabular figures everywhere (`font-variant-numeric: tabular-nums` on `html`), so values line up in cards, the ranking and the trend.
- Body text is 1rem. Section titles are 1rem at weight 600. Values on the cards are 1.125–2.75rem at weight 600 (Layout, the four national cards).

## Colours

The theme is the daisyUI 5 theme `heat` in `src/app.css`, on Tailwind v4. daisyUI's classes carry the prefix `d-`, so they never clash with the page's own class names.

| Token                     | Value     | Use                                                                                                                                                 |
| ------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--color-primary`         | `#1e3f73` | น้ำเงินกรมท่า: section title bands, the table header, the page title, focus rings (white on a title band), the pinned Province                         |
| `--color-primary-content` | `#ffffff` | Text on the primary colour (10.43:1)                                                                                                                |
| `--color-secondary`       | `#e8edf5` | The data-time pill, the averages card, the row of a pinned Province in the ranking and the trend chart's today column. Primary text on it is 8.87:1 |
| `--color-base-100`        | `#ffffff` | Cards                                                                                                                                               |
| `--color-base-200`        | `#f2f4f7` | Page background                                                                                                                                     |
| `--color-base-300`        | `#dde1e6` | Borders of buttons and the tooltip                                                                                                                  |
| `--color-line`            | `#dde1e6` | Card borders and chart grid lines                                                                                                                   |
| `--color-banner-line`     | `#f2d27a` | The line under the fetch-failed bar                                                                                                                 |
| `--color-base-content`    | `#1a1d21` | Text                                                                                                                                                |
| `--color-muted`           | `#555d66` | Secondary text: 6.68:1 on white, 6.06:1 on the page background, at least 5.53:1 on every level tint                                                 |
| `--color-warning`         | `#fff4d6` | Background of the fetch-failed bar, with text `#1a1d21` (15.43:1)                                                                                   |
| `--color-error`           | `#b3261e` | The emergency text of the footer on the page background (5.93:1). A red no Risk Level uses                                                          |
| `--color-success`         | `#2e7d32` | Not used on the page. Kept apart from the เฝ้าระวัง green so a daisyUI success class cannot show a level                                              |

### Risk Level colours

These colours mark Risk Levels, the pale blue ปกติ and the grey ไม่มีข้อมูล only. Nothing else on the page uses them, and no theme token in `src/app.css` reuses one. `src/lib/map-level.ts` holds them, and `src/lib/design.test.ts` checks that this table matches it, that no theme token reuses a fill, and that every badge passes WCAG 2.2 AA for normal text (4.5:1).

| Level     | Fill      | Badge text | Contrast | Tint      |
| --------- | --------- | ---------- | -------- | --------- |
| อันตรายมาก | `#d32f2f` | `#ffffff`  | 4.98:1   | `#fde4e2` |
| อันตราย    | `#f57c00` | `#1a1d21`  | 6.25:1   | `#fdecdb` |
| เตือนภัย    | `#f9c80e` | `#1a1d21`  | 10.71:1  | `#fdf5d6` |
| เฝ้าระวัง   | `#7cc242` | `#1a1d21`  | 7.77:1   | `#edf5e2` |
| ปกติ       | `#a9e6fc` | `#1a1d21`  | 12.41:1  | `#e8f8fe` |
| ไม่มีข้อมูล   | `#8f969e` | `#1a1d21`  | 5.66:1   | `#f2f4f7` |

- **Fill** colours the map, the legend swatch, the badge, the trend's points, the bars of the two bar charts and the face in the advice table. They are the vivid red, orange, yellow and green of the mockup.
- **Badge text** is the text on the fill. The mockup puts white text on the orange อันตราย badge, which measures 2.70:1. The page uses dark text there instead, as on เตือนภัย and เฝ้าระวัง.
- **Tint** is the background of the level's row in the advice table, of its level card, and of the hottest Province's card when that Province is at the level, ปกติ included. Both cards also have the fill as their border, and the level card has it as its icon colour. Its number and title are in the text colour, because the fills fail 4.5:1 on their tints.
- Every badge names its level in words, so colour is never the only sign of a level.

## Icons

One set: lucide line icons from `@lucide/svelte`, imported one by one, always `aria-hidden`. No coloured illustrations. Every forecast day has the same `thermometer`: the system has no data on clouds or rain, so no icon may suggest them.

The advice table's faces fill a circle with the level's colour and draw the face over it in text colour: `face-slightly-smiling` (เฝ้าระวัง), `face-neutral` (เตือนภัย), `face-slightly-frowning` (อันตราย). Lucide has no face with crossed-out eyes for อันตรายมาก, so `LevelFace.svelte` draws one on lucide's 24-unit grid and stroke.

## Layout

The source order is the phone's reading order. The grid in `src/lib/components/DashboardPage.svelte` places the parts on wider screens. The breakpoints are in `src/lib/breakpoints.ts` and apply to the width of that component's `page` container: on `/` the width the page has, which is the viewport's less a classic scrollbar where the browser shows one (about 15 px on desktop Windows and Linux; phones and macOS overlay theirs), and a fixed 1280 px on the Dashboard Image's page `/dashboard-image`. CSS container queries cannot read it, so `DashboardPage.svelte`, `ProvinceMap.svelte`, `ProvinceRanking.svelte`, `AdviceTable.svelte` and `+page.svelte` repeat 760, 761 and 1024.

- **Phone (up to 760 px)**: one column. Title and data time, the four national cards two by two, the map with the legend under it at every phone width, the Province Ranking, the forecast, the trend, the chart of the Regions, the chart of the Provinces at each level, the advice as one card per level, then the footer.
- **Tablet (761–1023 px)**: two columns. The four cards in one row on top, the map beside the Province Ranking (the legend beside the map when the card has room, otherwise under it), the forecast beside the trend, the two bar charts side by side, then the advice table and the footer.
- **Wide (1024 px and up)**: the map on the left, two rows high, a third of the width, with the legend beside it when the card has room. The four cards in one row on the right. Under them the forecast, its days stacked, and the wider trend. Then the chart of the Regions, the chart of the Provinces at each level and the Province Ranking, equally wide. Then the advice table and the footer, each at full width.
- With `FORECAST_DAYS` 0 there is no forecast card, and the trend takes its place too.
- **The division's logo** (`src/lib/assets/division-logo.png`, the supplied file with its empty margins cut off) is left of the title, with its own two lines of text. It is 5.5rem high, and 3.5rem on a phone, where the title may break over two lines. The Dashboard Image shows it too.
- **The four national cards** come in this order. The averages card has the mean maximum temperature over the National Heat Index with its badge, a thin line between them, in smaller text (0.8125rem labels, 1.125rem values). The hottest card names the first Province of the Province Ranking with its value and badge, and "และอีก N จังหวัด" when others have the same value. The two level cards count the Provinces at the two highest Risk Levels present today, higher first (`src/lib/national-cards.ts` holds the rule), with a 1.25rem heading and a 2.75rem number at 1280 px, 1rem and 2.25rem on a phone, and less where the cards are narrow. The two headings stay on one line, so the two numbers are at the same height.
- **The shade note** is small muted text under the map's legend. It always shows, in the Dashboard Image too.
- The fetch-failed bar is at the very top, at full width, above the title.
- The page is at most 90rem wide, with a 1rem gutter on each side. No part scrolls sideways at 360 px.
- **The map's Region** is chosen in the map card's title band, beside the heading and not inside it: a native select with a pale outline on primary, 1rem text, 2.75rem high, with a white focus ring. The map keeps its size and shows the Region whole with a small margin. The other Provinces stay in their colours at 25% opacity. The map's lines have the same width at every zoom. A Province pointed at or pinned has a primary line along its shape and no box. The Dashboard Image shows the whole country without the select.
- **The dialog of all 77 Provinces** opens from "ดูเพิ่มเติม", an outlined button under the ranking. It has a primary title band with the close button, at most 36rem of width and 85% of the screen's height, and a dark backdrop. The list scrolls inside it under fixed column headings, and the page behind does not scroll. `ProvinceTable.svelte` draws its rows and those of the ranking.
- **The bar chart** (`BarChart.svelte`, for the Regions and for the Provinces at each level) has bars from 0, round ticks with a grid line each, the value over each bar and the label under it, and stretches to the height of its row. A bar has the fill of its Risk Level, so its colour never tells a Region. Without a value, muted "ไม่มีข้อมูล" stands in place of the bar. Labels are 0.75rem and break over two lines when a bar is narrow. A visually hidden table gives the same values. Muted text under the counts says how many Provinces have no data.
- Cards have a 1px border, a 0.75rem radius and no shadow. A card with a title band has the band in primary across its top.

## Content rules

- The advice is the Department of Health's text, word for word (`src/lib/advice.ts`), lowest level first. It is the mockup's, except the เตือนภัย text for ประชาชนทั่วไป, which the owner replaced in #112 with a newer text of the Department, without the hours 10.00 – 16.00.
- The footer has the lines of #14 and nothing else, with the weather sources as #87 changed them, "ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com": no links. The emergency text of #112 is on three lines with one left edge, "ถ้าพบผู้มีอาการ" / "สับสน ชัก หมดสติ หรือ กรณีฉุกเฉิน" / "โทร 1669": the first two at 1.125rem, the last at 2rem. It is text, not a button or a `tel:` link, and it is not fixed to the screen. `app.html` turns off telephone-number detection so that iOS does not make it a link.
- The data-time line says which day the values forecast and when the data was fetched: "คาดการณ์สูงสุดวันนี้ 13 ธ.ค. 2569 (ข้อมูล ณ 11.00 น.)". When the Data Time is on another day, its date comes before the time, "(ข้อมูล ณ 12 ธ.ค. 23.00 น.)". With no reading today the line claims nothing about today, "ข้อมูล ณ 12 ธ.ค. 2569 06.00 น.".
- No label "ค่าคาดการณ์" on the cards or the map (the trend chart's legend names its dashed Outlook line "ค่าคาดการณ์", as #45 requires), and no section on how the values are calculated.
