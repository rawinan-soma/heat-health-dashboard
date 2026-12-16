# Dashboard Image

A button at the top right of the header, `บันทึกเป็นภาพ (รอบ 06:00 น.)` with the lucide `download` icon, downloads the Dashboard Image: a JPG of the whole page in the wide-screen layout, 1920 px wide, named `heat-health-2026-12-13-0600.jpg` for the 06:00 slot of 2026-12-13. The `dashboard-image` job makes it after each fetch job by photographing the render page `/dashboard-image`, which shows the same parts as `/` in the wide-screen layout at any viewport, with no button, tooltip, highlight or the hint `แตะชื่อจังหวัดเพื่อดูบนแผนที่…` (it stays on `/`), plus the Data Time as `ข้อมูล ณ 13 ธ.ค. 2569 06:00 น.` and the site's address from `SITE_URL`. The button and the file name carry the slot of the image's Fetch Run, the round. The Data Time is an earlier hour when that round had fewer than 67 Points. The image is ready only while it shows the hourly Fetch Run that recorded its status last, by id and slot, and the first Point with a value on it has not expired. Otherwise the button stays in place, disabled, as `ภาพยังไม่พร้อม` (#51): with no image yet, after a newer Fetch Run with a status, and when a Point on it has expired or no Province has a value. A Fetch Run with no status yet does not change it. A server without `DASHBOARD_IMAGE_DIR` makes no image at all and shows no button.

## Sub-features

- `button` shows the label with the slot time on a wide screen, and only the icon at 760 px or less, with the full label as its accessible name. It is a plain link to `/dashboard-image.jpg` and adds no client JavaScript. When the image is not ready it is a disabled `<button>` in the same place with the same icon, labelled and named `ภาพยังไม่พร้อม`, icon-only at 760 px or less.
- `download` answers `/dashboard-image.jpg` with `image/jpeg` and `Content-Disposition: attachment; filename="heat-health-YYYY-MM-DD-HHMM.jpg"` (the slot in Asia/Bangkok time) while ready, and 404 otherwise. It never makes an image.
- `render-page` `/dashboard-image` is server-rendered only (`csr = false`), `noindex`, 1280 px wide at any viewport, and carries `data-fetch-run-id`, `data-scheduled-slot` and `data-forecast-expires-at` on `[data-dashboard-image]` for the job to read.
- `job` `src/jobs/dashboard-image.ts` opens `DASHBOARD_IMAGE_URL` at 1280x800, scale 1.5, waits for Kanit and the map, takes a full-page JPEG at quality 85 and renames the JPG and then `dashboard-image.json` into `DASHBOARD_IMAGE_DIR`, removing any other JPG and any `.tmp` file a crashed run left there. Each run first removes an image on which a Point has expired (or whose metadata it cannot read), by the clock `FIXED_NOW` sets or the real one. A render page with no value today or in the Outlook makes no image, removes the old one and exits 0. A render page that does not open exits 1 and leaves an image that has not expired.
- `compose-job` the Compose service `dashboard-image` (profile `jobs`, so `up` never starts it) runs the job from its own image, the `dashboard-image` stage of the Dockerfile, which holds Chromium; the app image holds none. It opens `http://heat-health-web:3000/dashboard-image` over the Compose network and writes the `images` volume, which `web` mounts read-only at `DASHBOARD_IMAGE_DIR=/images`. `ops/systemd/heat-health-dashboard-image.service` runs it once each time `heat-health-fetch.service` ends (`OnSuccess=` and `OnFailure=`).

## How to get to it (user POV)

- Open `/` and press the button at the top right of the header. On a phone it is the download icon at the end of the header.
- Open `/dashboard-image` to see the page the image is made from.

## Driving it with control.ts

Preconditions:

- The baseline run, launched with `--target node` (the default). Its server gets `DASHBOARD_IMAGE_DIR=<run>/dashboard-image` and `SITE_URL=https://heat.example.org`.
- For `compose-job`, a run launched with `--target compose`. Its `compose.env` sets `SITE_URL=https://heat.example.org`, which `compose.yaml` passes to `web`.

- **No image yet.** Right after `C launch --run <id>`, `/` shows the disabled `ภาพยังไม่พร้อม` button and `/dashboard-image.jpg` answers 404.
- **Make the image.** Run `C image --run <id>`. It exits 0 and prints `dashboard-image: heat-health-2026-12-13-0600.jpg of Fetch Run 3`. `<run>/dashboard-image/` then holds that JPG and `dashboard-image.json`; `evidence/dashboard-image.log` keeps the output.
- **Button and download.** Reload `/`: the button reads `บันทึกเป็นภาพ (รอบ 06:00 น.)`. `curl -sI <url>/dashboard-image.jpg` shows `200`, `image/jpeg` and the attachment name. Open the JPG and check by eye: the wide layout, the Kanit font, the map, the footer, `ข้อมูล ณ 13 ธ.ค. 2569 06:00 น.` and `https://heat.example.org` at the top right, and no `แตะชื่อจังหวัดเพื่อดูบนแผนที่…` under the dangerous Provinces.
- **A newer Fetch Run.** Run `C fetch --run <id> --at 2026-12-13T11:01:00Z`, a fetch in the 18:00 slot, then reload `/`: the button reads `ภาพยังไม่พร้อม` and is disabled, and the download answers 404 until `C image --run <id>` runs again. `<run>/dashboard-image/` still holds the older image.
- **A round with 66 Points.** Run `C fetch --run <id> --scenario many-missing --at 2026-12-13T00:01:00Z`, the 07:00 slot, then `C image --run <id>`. The button reads `บันทึกเป็นภาพ (รอบ 07:00 น.)` and the file is `heat-health-2026-12-13-0700.jpg`, while the page and the image still say `06:00 น.` as the Data Time.
- **A render that fails.** Run `C image --run <id> --url <url>/no-such-page`. It exits 1 (the log shows `the render page answered 404`) and `<run>/dashboard-image/` keeps its files.
- **Every Point expired.** Launch a run whose Points have expired, `C launch --run old --scenario expired`, copy another run's `dashboard-image/` folder into `<run>/dashboard-image/`, and run `C image --run old`: it exits 0, prints `the page shows no Forecast Set, so no image` and empties the folder; `/` shows `ภาพยังไม่พร้อม` and the download answers 404. `/health` answers as it did before.
- **Phone.** `C drive a11y --run <id> --viewport 360x800`, before and after the image is made: the button is icon-only, named `ภาพยังไม่พร้อม` or with the slot time, and `violations` is `[]`.
- **The Compose job.** On a `--target compose` run, the same steps hold: before `C image --run <id>`, `docker compose ps -a` lists only `web` and `/dashboard-image.jpg` answers 404. `C image` runs `docker compose run --rm -T dashboard-image`, exits 0 and prints `dashboard-image: heat-health-2026-12-13-0600.jpg of Fetch Run 3`. The button then shows and the download answers `200`, `image/jpeg`, a 1920 px wide JPG. `docker compose exec web touch /images/x` fails with `Read-only file system`. After `C fetch --run <id> --at 2026-12-13T11:01:00Z --scenario e2e` the button reads `ภาพยังไม่พร้อม` and the download answers 404 until `C image` makes `heat-health-2026-12-13-1800.jpg` of Fetch Run 6.

## Gotchas

- The `layout` recipe counts every link but the download one, so it passes before and after `C image`.
- The job reaches web as `heat-health-web`, a network alias in `compose.yaml`, not as `web`: Chromium's HSTS preload list covers the bare name `web` (and `app`), so Chromium opens `http://web:3000` as HTTPS and fails with `net::ERR_SSL_PROTOCOL_ERROR`, even with `--disable-features=HttpsUpgrades`.
- The `images` volume takes the node user's ownership from `/images` in whichever image mounts it first, so both images create that folder.
- The job is Playwright's Chromium from `@playwright/test`, the same version the e2e tests use.
- `tests/e2e/dashboard-image.test.ts` runs the same journeys in CI against the server on the fetched database, whose image the global setup makes with the real job entry, and against servers whose image is stale (a fetch after the image), or was removed by the job (every Point expired, empty database). The global setup leaves a `.tmp` file in the fetched database's folder after its first image and then runs the job again, and one in the expired and empty databases' folders before their run; each run removes it. The failing-render journeys run the job into a test's own folder, on the Chromium project only.
- `/health` never reads the image folder: `dashboard-image.test.ts` (unit) checks it answers the same with a ready image, and with metadata it cannot use, as with none.
