# No-data banner

When no forecast that has not expired is left to show, the page says at the top, above the heading, that fetching failed: `ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้`. Every Province is grey as no data, the data time under the heading is gone, and every national and forecast card reads `—` and `ไม่มีข้อมูล` (see `national-cards.md`). A partial set, or one whose days lack an hour from 10:00 to 18:00, shows its missing Provinces as no data without the banner, even when all 77 are missing (the `short-today` scenario in `national-cards.md`).

## Sub-features

- `banner-first-deploy` shows the banner on an empty database.
- `banner-failed-fetch` shows the banner when every attempt of the only slot failed, or the quota stopped it.
- `banner-expired` shows the banner when the only Forecast Set is older than 24 hours.
- `banner-hidden` shows no banner when a set exists, even a partial one.

## How to get to it (user POV)

- Open `/` while the system has no forecast to show.

## Driving it with control.ts

Preconditions:

- The run each journey names.

- **First deploy.** Run `C launch --run empty --scenario empty`, then `C drive page --run empty`. `alerts` is the banner text above. `C drive map --run empty` tallies 77 `no-data`.
- **Failed fetch.** Run `C launch --run all-fail --scenario all-fail` or `--scenario quota`. The launch JSON shows the fetch exit 1. `C drive page` shows the banner, and `C drive map` tallies 77 `no-data`.
- **Expired.** Run `C launch --run expired --scenario full --fetch-at 2026-12-11T23:01:00Z` (06:01 the day before, 30 hours before the server's clock). The fetch succeeds, but `C drive page --run expired` shows the banner and `C drive map --run expired` tallies 77 `no-data`. Use `full`, not `e2e`: the `e2e` pins expect coloured Provinces and the map recipe reports them as mismatches.
- **Hidden.** On the baseline, `C drive page --run <id>` shows `alerts: []`, with Narathiwat grey.
- **Proof.** `page.png` and `page.aria.yml` in `evidence/page-<browser>-<viewport>/`. The ARIA snapshot lists the alert before the heading. `map.png` shows the grey map.

## Gotchas

- The banner shows on a first deploy too, before any fetch ran. Its wording still says fetching failed, as the spec asks.
- `pnpm test:e2e` checks the empty and the expired state on servers of their own (`tests/e2e/empty-database.test.ts`, `tests/e2e/expired-forecast.test.ts`).
