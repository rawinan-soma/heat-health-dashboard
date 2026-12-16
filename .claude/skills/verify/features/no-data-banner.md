# No-data banner

When no Point has an unexpired forecast, so every last fetch is more than 24 hours old or there was none, the page says at the top, above the heading, that fetching failed: `ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้`. Every Province is grey as no data and every national and forecast card reads `—` and `ไม่มีข้อมูล` (see `national-cards.md`). The Data Time stays under the heading, so a visitor sees how old the last data is; it is absent only when no hour ever got 67 Points. One unexpired Point is enough to hide the banner. Unexpired Points whose days lack an hour from 10:00 to 18:00 show no data without the banner, even when all 77 do (the `short-today` scenario in `national-cards.md`).

## Sub-features

- `banner-first-deploy` shows the banner on an empty database.
- `banner-failed-fetch` shows the banner when every attempt of the only slot failed.
- `banner-expired` shows the banner, with the Data Time, when every Point's last fetch is more than 24 hours old.
- `banner-hidden` shows no banner while any Point has an unexpired forecast.
- `banner-old-job` ignores what the WeatherAPI job stored (until #68).

## How to get to it (user POV)

- Open `/` while the system has no unexpired Point.

## Driving it with control.ts

Preconditions:

- The run each journey names.

- **First deploy.** Run `C launch --run empty --scenario empty`, then `C drive page --run empty`. `alerts` is the banner text above. `C drive map --run empty` tallies 77 `no-data`.
- **Failed fetch.** Run `C launch --run all-fail --scenario all-fail`. The launch JSON shows the fetch exit 1. `C drive page` shows the banner, and `C drive map` tallies 77 `no-data`.
- **Expired.** Run `C launch --run expired --scenario expired`, whose fetch runs at 06:01 the day before, 26 hours before the server's clock. The fetch succeeds, but `C drive page --run expired` shows the banner, `C drive map --run expired` tallies 77 `no-data`, and `C drive cards --run expired` has `pinned: true` and still `shown.stamp` `ข้อมูลล่าสุด: 12 ธ.ค. 2569 06:00 น.`.
- **Hidden.** On the baseline, `C drive page --run <id>` shows `alerts: []`, with Narathiwat grey.
- **Old job's values ignored (until #68).** Run `C launch --run old-job --scenario old-job`. The WeatherAPI job stores 77 Points, and `C doctor` shows them, but `C drive page` shows the banner, `C drive cards` has no stamp and `C drive map` tallies 77 `no-data`.
- **Proof.** `page.png` and `page.aria.yml` in `evidence/page-<browser>-<viewport>/`. The ARIA snapshot lists the alert before the heading. `map.png` shows the grey map.

## Gotchas

- The banner shows on a first deploy too, before any fetch ran. Its wording still says fetching failed, as the spec asks.
- `pnpm test:e2e` checks the empty and the expired state on servers of their own (`tests/e2e/empty-database.test.ts`, `tests/e2e/expired-forecast.test.ts`).
