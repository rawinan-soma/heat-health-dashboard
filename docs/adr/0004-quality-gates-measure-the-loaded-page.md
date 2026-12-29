# The quality gates measure the page a browser loads, in a CI job of their own

#24 sets three gates on the page: at most 150 KB of JavaScript and 400 KB in all, gzip; a server render of `/` within 500 ms on all 77 Points; and no WCAG 2.2 AA violation that axe-core finds. They are Playwright tests in `tests/gates/`, run by `pnpm test:gates` in the `gates` job of CI, and the image publish job needs that job.

- **Size** is the sum of every resource Chromium loads for `/` on a database with all 77 Points, each gzipped at level 9 as the Node server precompresses its assets. That counts the HTML with its inline map, the JavaScript (the TopoJSON is inside it), the CSS and the Kanit font files the page uses. A KB is 1,000 bytes, the stricter reading.
- **Render time** is the time from request to the last byte of `GET /` over loopback, on a database with all 77 Points and the hours and Fetch Runs of a year, because no past hour is ever deleted (ADR 0006). The test starts three fresh servers and times the first request of each, which also computes the page's read model, then times 20 more requests on the last one. The median of each series must be at most 500 ms.
- **Accessibility** runs axe-core with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` at 1280 px and 360 px: with data at every Risk Level, with all 77 Points, with a Province pinned from the list by the keyboard, with the dialog of all 77 Provinces open (#94), with three of the explanation dialogs open (#114), with the map zoomed to a Region (#97), and with the fetch-failed banner on an empty and on an expired database.

## Considered options

- **Sum the files in `build/client`.** It would count every font subset and format, used or not, and miss the HTML, which carries the map. The page a browser loads is what a visitor pays for.
- **Time every request against the limit, or the slowest.** One slow CI runner moment would fail the build with no change to the code. A median of several requests moves only when the page itself gets slower, so the limit stays at 500 ms with no allowance added.
- **Time only warm requests.** A server's first request after a fetch or a restart also builds the read model; it is the slowest real request, so the gate times it.
- **Run the gates in the e2e job.** That job runs three browsers in parallel, which would compete with the render-time measure. The gates job runs one test at a time.

## Consequences

- A change that adds a font weight or subset, a dependency or markup to the map shows in the size gate.
- On 2026-12-14 the page loaded 100.7 KB of JavaScript and 235.0 KB in all, gzip; the first render took about 150 ms and a warm one under 10 ms on a development machine.
