# Quality gates

CI checks three things on the built page before an image may be published (#24): its gzip size, how fast the server renders `/` on all 77 Points, and axe-core's WCAG 2.2 AA rules. The gates run in CI as `pnpm test:gates` (`tests/gates/`). The `weight` and `a11y` recipes reproduce the size and accessibility gates on a run of this skill, with screenshots and an ARIA snapshot, so a failure can be investigated.

## Sub-features

- `weight` sums the gzip size of every resource the page loads: at most 150 KB of JavaScript and 400 KB in all, the HTML, CSS, TopoJSON (inside the JavaScript) and fonts included. A KB is 1,000 bytes.
- `render-time` times `GET /` on a database with all 77 Points, five past days of values and a year of older hours (about 690,000 rows): the first request of three fresh servers and 20 requests once the page cache is warm. The median of each must be at most 500 ms. The Playwright global setup fails when that database lacks a value today for any of the 77 Points, so the size and accessibility gates measure the same full page.
- `a11y` runs axe-core with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` and expects no violation, at 1280x900 and 360x800, with data, with a Province pinned from the ranking by the keyboard, with the dialog of all 77 Provinces open, with three of the explanation dialogs open, with the map zoomed to a Region and a Province in it pinned, and with the fetch-failed banner.

## How to get to it (user POV)

- The gates have no user surface. A visitor notices them only as a page that stays light, fast and accessible.

## Driving it with control.ts

Preconditions:

- A `full` run for weight (`C launch --run full --scenario full`), the baseline for data with every Risk Level, and an `all-fail` run for the banner.

- **Weight.** `C drive weight --run full` and again with `--viewport 360x800`. `gzipBytes` gives `javaScript` and `page`; `result.json` lists each resource with its type and gzip bytes. On 2026-12-17 it read about 102.8 KB and 238.5 KB at both widths; a build can move either by a few bytes.
- **Accessibility.** `C drive a11y --run <id>` at `1280x900` and `360x800` on the baseline, a `full` run and an `all-fail` run. Give a Province code (`C drive a11y --run <id> 20`) to pin it from the Province Ranking with the keyboard first. `C drive dialog` runs the same rules on the dialog of all 77 Provinces, and `C drive explanations` on each of the eight explanation dialogs. `violations` must be `[]`. Proof is `a11y.png` and `a11y.aria.yml` in `evidence/a11y-<browser>-<viewport>/`.
- **Render time.** Run `pnpm test:gates render-time` from the repository root. It needs no run of this skill: it starts its own servers on the database the Playwright global setup fills. It prints every time in ms.
- **All gates as CI runs them.** `pnpm test:gates`.

## Gotchas

- Never move a limit to make a gate pass. A page over a budget or with a violation is fixed in the page.
- The `page` recipe's `encodedBytes` are what the browser received, Brotli for most assets and plain HTML for the page. They are not the gzip budget. Use `weight`.
- `weight` counts what Chromium loads. Fonts load per `unicode-range`, so a page that starts using another Kanit subset or weight grows by that font file.
- Render time is measured from the client over loopback, so it includes HTTP; the server alone takes less.
