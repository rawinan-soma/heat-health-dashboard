# The Dashboard Image is made by its own job after each fetch job, not in the browser or on request

Staff post the Dashboard Image under the department's name, so it must look the same whoever presses the button and on whatever device, and the data behind it changes only when a fetch job runs, once an hour. A one-shot Compose service, `dashboard-image`, in the `jobs` profile like the fetch (ADR 0003), runs from its own Playwright image after each fetch job ends, whether it succeeded or failed (`OnSuccess=` and `OnFailure=` of `heat-health-fetch.service`). It opens the page over the Compose network at the wide-screen width, writes a JPG to a volume that web serves, and records which Fetch Run it shows. The button on the page is a plain download link.

## Considered options

- **In the visitor's browser** (`modern-screenshot` or similar). No server change, but the image differs by browser: Safari on iPhone often drops the Kanit font or the SVG map, and old phones run short of memory.
- **On the server when someone presses the button.** Same image every time, but web would carry Chromium (about 300 MB) and a public endpoint that starts a browser per request can be used to exhaust the LXC.
- **As the last step of the fetch job.** No new service, but the shared app image would carry Chromium, and a failed render would fail the Fetch Run.
- **On a timer of its own**, a fixed time after the fetch. A fetch job can run its retries until minute 58:35 of its hour, so the image would often show an earlier Fetch Run than the page and wait a whole slot to catch up.

## Consequences

- A second image to build and pull, used only by this job. CI builds it from the `dashboard-image` stage of the Dockerfile and publishes it beside the app's with the same `sha-` tag. The official Playwright image was the other choice, but it lacks the `@playwright/test` package the job imports, and its tag would be a second Playwright version to keep in step with `pnpm-lock.yaml`. The stage installs the version the lockfile pins, the one the e2e tests run.
- The image is not tied to `/health`: a failed render shows the button as not ready, and is in the journal, but does not report the site as down.
- The image holds values of the Current Forecast, so it can be downloaded only until the first Point with a value on it expires, 24 hours after that Point's last successful fetch. The next run of the job then removes it, which is why the job must follow every fetch job, a failed one included.
- The job runs once an hour (#66). When one is still running as the next fetch job ends, systemd starts no second one, and the button can say `ภาพยังไม่พร้อม` for up to an hour.
