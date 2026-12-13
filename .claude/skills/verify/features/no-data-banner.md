# No-data banner

When there is no Forecast Set to show, the page says so at the top, above the heading, with `ไม่มีข้อมูลดัชนีความร้อนในขณะนี้`, and every Province is grey as no data.

## Sub-features

- `banner-first-deploy` shows the banner on an empty database.
- `banner-failed-fetch` shows the banner when the only Fetch Run failed.
- `banner-hidden` shows no banner when a Forecast Set exists.

## How to get to it (user POV)

- Open `/` while the system has no forecast.

## Driving it with control.ts

Preconditions:

- A run launched with `--scenario empty` or `--scenario all-fail`, or the baseline for `banner-hidden`.

- **First deploy.** Run `C launch --run empty --scenario empty`, then `C drive page --run empty`. `alerts` is `["ไม่มีข้อมูลดัชนีความร้อนในขณะนี้"]`. `C drive map --run empty` tallies 77 `no-data`.
- **Failed fetch.** Run `C launch --run failed --scenario all-fail`. The launch JSON shows the fetch exit 1. `C doctor --run failed` shows one `failed` row. `C drive page --run failed` shows the same alert.
- **Hidden.** On the baseline, `C drive page --run <id>` shows `alerts: []`.
- **Proof.** `page.png` and `page.aria.yml` in `evidence/page-<browser>-<viewport>/`. The ARIA snapshot lists the alert before the heading.

## Gotchas

- The banner wording will change with #18, which makes it explain that the fetch failed and adds expiry after 24 hours. Update this file with that ticket.
