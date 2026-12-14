# Dashboard Image

A button at the top right of the header, `บันทึกเป็นภาพ (ข้อมูล 06:00 น.)` with the lucide `download` icon, downloads the Dashboard Image: a JPG of the whole page in the wide-screen layout, 1920 px wide, named `heat-health-2026-12-13-0600.jpg` for the 06:00 slot of 2026-12-13. The `dashboard-image` job makes it after each fetch job by photographing the render page `/dashboard-image`, which shows the same parts as `/` in the wide-screen layout at any viewport, with no button, tooltip, highlight or the hint `แตะชื่อจังหวัดเพื่อดูบนแผนที่…` (it stays on `/`), plus the line `ข้อมูล ณ 13 ธ.ค. 2569 06:00 น.` and the site's address from `SITE_URL`. The button shows only while the image shows the Fetch Run that recorded its status last and the Forecast Set on show has not expired; otherwise it is hidden (#50; #51 shows it disabled as `ภาพยังไม่พร้อม`).

## Sub-features

- `button` shows the label with the slot time on a wide screen, and only the icon at 760 px or less, with the full label as its accessible name. It is a plain link to `/dashboard-image.jpg` and adds no client JavaScript.
- `download` answers `/dashboard-image.jpg` with `image/jpeg` and `Content-Disposition: attachment; filename="heat-health-YYYY-MM-DD-HHMM.jpg"` (the slot in Asia/Bangkok time) while ready, and 404 otherwise. It never makes an image.
- `render-page` `/dashboard-image` is server-rendered only (`csr = false`), `noindex`, 1280 px wide at any viewport, and carries `data-fetch-run-id`, `data-scheduled-slot` and `data-forecast-expires-at` on `[data-dashboard-image]` for the job to read.
- `job` `src/jobs/dashboard-image.ts` opens `DASHBOARD_IMAGE_URL` at 1280x800, scale 1.5, waits for Kanit and the map, takes a full-page JPEG at quality 85 and renames the JPG and then `dashboard-image.json` into `DASHBOARD_IMAGE_DIR`, removing any other JPG there.

## How to get to it (user POV)

- Open `/` and press the button at the top right of the header. On a phone it is the download icon at the end of the header.
- Open `/dashboard-image` to see the page the image is made from.

## Driving it with control.ts

Preconditions:

- The baseline run, launched with `--target node` (the default). Its server gets `DASHBOARD_IMAGE_DIR=<run>/dashboard-image` and `SITE_URL=https://heat.example.org`.

- **No image yet.** Right after `C launch --run <id>`, `/` has no button and `/dashboard-image.jpg` answers 404.
- **Make the image.** Run `C image --run <id>`. It exits 0 and prints `dashboard-image: heat-health-2026-12-13-0600.jpg of Fetch Run 4`. `<run>/dashboard-image/` then holds that JPG and `dashboard-image.json`; `evidence/dashboard-image.log` keeps the output.
- **Button and download.** Reload `/`: the button reads `บันทึกเป็นภาพ (ข้อมูล 06:00 น.)`. `curl -sI <url>/dashboard-image.jpg` shows `200`, `image/jpeg` and the attachment name. Open the JPG and check by eye: the wide layout, the Kanit font, the map, the footer, `ข้อมูล ณ 13 ธ.ค. 2569 06:00 น.` and `https://heat.example.org` at the top right, and no `แตะชื่อจังหวัดเพื่อดูบนแผนที่…` under the dangerous Provinces.
- **A newer Fetch Run.** Run `C fetch --run <id>`, then reload `/`: the button is gone and the download answers 404 until `C image --run <id>` runs again.
- **Phone.** `C drive a11y --run <id> --viewport 360x800` after the image is made: the button is icon-only and `violations` is `[]`.

## Gotchas

- The `layout` recipe counts every link but the download one, so it passes before and after `C image`.
- A `--target compose` run has no `dashboard-image` service yet (#52), so `C image` refuses it.
- The job is Playwright's Chromium from `@playwright/test`, the same version the e2e tests use.
- `tests/e2e/dashboard-image.test.ts` runs the same journeys in CI against the server on the fetched database, whose image the global setup makes with the real job entry.
