# Explanations

A small round button with an "i" stands in each card and chart, the ranking and the map, and after the data-time line (#114). A press opens a dialog that says where the number comes from. The page has eleven such buttons and eight dialogs, because the four level cards open the same one. A button is named `คำอธิบาย: <what it explains>`. A dialog has a title band, the text and `ปิด`, and scrolls inside when the screen is short. It closes with `ปิด`, Escape or a press on the backdrop, then gives the focus back to its button and leaves a pin on the map in place. The Dashboard Image has no such button.

## Sub-features

- `explanation-source` explains where a Province's value comes from. Its button follows the data-time line, so a page without a Data Time has neither.
- `explanation-levels` is the one dialog of the four level cards. It lists the range of each Risk Level, and so does `explanation-map`.
- `explanation-averages`, `explanation-hottest`, `explanation-ranking`, `explanation-trend` and `explanation-regions` explain their cards, the ranking and the charts.
- `explanation-forecast-days` leaves out of the trend's text each day the chart does not show, with `FORECAST_DAYS` 1 or 0.
- `explanation-close` closes with `ปิด`, Escape and the backdrop. The focus returns to the button. That Escape keeps the pin, and the next one drops it.
- `explanation-double-click` opens or closes a dialog once for a double click, and pins no Province under the second press.
- `explanation-touch` gives the button a target of 44 px on a touch screen.

## How to get to it (user POV)

- Open `/` and press the "i" at the end of a heading or a card's title.
- With a keyboard, press Tab until the button is focused, then Enter.

## Driving it with control.ts

Preconditions:

- The baseline run (scenario `e2e`) unless a journey names another.

- **Every dialog, every way to close.** Run `C drive explanations --run <id>`, also with `--viewport 360x800` and `--browser firefox`. `ok: true`, `pinned: true`, `buttons` has eleven names, `dialogs` eight titles, and `problems` and `violations` are `[]`. The recipe pins the first Province of the ranking, then opens each button three times and closes it with `ปิด`, Escape and the backdrop. Each time it compares the text with `tests/e2e/expected-explanations.ts`, the text of #114 word for word, and checks the focus and the pin. Look at `explanation-1.png` to `explanation-8.png`.
- **Fewer forecast days.** Run the recipe on a run launched with `--forecast-days 1`, and on one with `--forecast-days 0`. The trend's text is compared with `expectedTrendTexts` for that number of days.
- **No Data Time.** Run it on an `all-fail` or `empty` run. `buttons` has ten names, without `คำอธิบาย: ค่าของแต่ละจังหวัดมาจากไหน`, and `pinned` is false because the ranking has no Province.
- **Double click, held key, drag and touch.** `pnpm exec playwright test explanations --project=chromium --project=firefox` covers them. The recipe does not.
- **Proof.** `explanation-<n>.png` and `result.json` in `evidence/explanations-<browser>-<viewport>/`.

## Gotchas

- `PressGuard.svelte` ignores a second press within 500 ms and 24 px of one that opened or closed a dialog. A script that presses at once in the same place sees nothing happen, so the recipe waits `DOUBLE_CLICK_MS` before each mouse press.
- The dialog is in the page only while it is open, so its text is neither in the served HTML nor in another recipe's ARIA snapshot.
- The expected texts are the owner's. A failing comparison means the page changed the text. Fix the page, unless the owner changed the text.
