# Operator runbook

This runbook is for the operator (ผู้ดูแลระบบ), who installs and runs the heat health dashboard on the Proxmox server. It covers the first install, the Cloudflare Tunnel, the uptime monitor, the fetch job and its timer, the Dashboard Image job that follows each fetch job, deploys and upgrades, the nightly backup, restoring a backup, the release checklist, the weekly check, and [the switch from WeatherAPI to TMD](#8-switch-from-weatherapi-to-tmd), for a server that still runs the old version, with the way back. "WeatherAPI" means two things here: the old version took all its data from it, which is what section 8 is about, and this version takes only the day after tomorrow from it ([The WeatherAPI key](#the-weatherapi-key)). It follows the deploy of `rawinan-soma/as-dashboard`: Docker Compose in an LXC, an image built by CI and published to GHCR, a Cloudflare Tunnel, a nightly backup inside the LXC and a nightly vzdump snapshot of it.

The operator does every Proxmox, Cloudflare and UptimeRobot step by hand. Nothing in this repository logs in to the server, and GitHub holds no key to it. The TMD token, the WeatherAPI key, the tunnel token and the alert email never go into the repository, CI or a log.

> ⚠️ **This version has not run on the real server yet.** Its Compose project, fetch job, backup and restore have run only on the developer's machine, against fakes of the weather services. The first install in section 1, or the switch in section 8 on a server that runs the old version, is the first real run, so do every check it lists. The Proxmox, Cloudflare and UptimeRobot steps were not run while this runbook was written; check them against the versions you have.

## Names used here

Every name below is an example. Use your own.

| Example                         | Stands for                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `example.org`                   | Your domain, the one as-dashboard is on                                        |
| `https://heat.example.org`      | This dashboard's public address: a subdomain of the same domain, its own tunnel |
| LXC `220`                       | The production LXC                                                             |
| LXC `292`                       | A temporary LXC for a restore test                                             |
| `192.0.2.20`                    | The production LXC's LAN address                                               |
| `backup-store`                  | The Proxmox storage that holds the nightly snapshots                           |
| `/opt/heat-health-dashboard`    | The project folder in the LXC. The systemd units name this path.              |

Commands marked **LXC** run as root in `/opt/heat-health-dashboard` inside the LXC. Commands marked **host** run as root on the Proxmox host.

## 1. First install

This is for a server that has never run the dashboard. A server that runs the old version, which fetches everything from WeatherAPI at 06:00 and 18:00, follows [section 8](#8-switch-from-weatherapi-to-tmd) instead.

### The owner's two checks

The owner does both checks before the public can see any TMD data, and writes the answers in [Records](#records). On a first install, do not go past 1.4 until both are ticked, because 1.5 opens the page to the public. On a switch, do not start before both are ticked.

- [ ] **Token lifetime.** How long the TMD token works, from the TMD site or from TMD itself. When this was written it was not known. Write its expiry date, and who changes it before then ([Changing the TMD token](#changing-the-tmd-token)). The weekly check compares that date with today.
- [ ] **TMD's terms.** TMD allows its forecasts, and the Heat Index worked out from them, on a public page and in an image that staff post, and says how to name the source. No clear terms had been found when this was written, so ask TMD.

### 1.1 Create the LXC

**host.** Create an unprivileged LXC with nesting and keyctl, which Docker needs. For example, from a Debian template:

```sh
pct create 220 local:vztmpl/<debian template>.tar.zst --hostname heat-health \
  --unprivileged 1 --features nesting=1,keyctl=1 \
  --cores 1 --memory 1024 --rootfs local-lvm:20 \
  --net0 name=eth0,bridge=vmbr0,ip=192.0.2.20/24,gw=192.0.2.1 --onboot 1
pct start 220
```

**LXC.** Install Docker Engine with its Compose plugin from Docker's own apt repository (Docker's install guide for Debian), then check:

```sh
docker compose version
docker buildx version
systemctl --version
```

The deploy job reads GHCR with buildx. It keeps the images of 3 versions, about 1 GB each, and needs 3 GB free for the next one, which is why the example has a 20 GB disk.

The timers name Asia/Bangkok themselves, so the LXC's own time zone does not move them. Set it anyway, so the logs read in Thai time: `timedatectl set-timezone Asia/Bangkok`.

### 1.2 Copy the project files

The LXC needs these files from the repository, taken at the same commit as the image you will run: `compose.yaml`, `.env.example`, `ops/` and this runbook. Nothing is built on the server. Put them in `/opt/heat-health-dashboard` and keep the scripts executable:

```sh
chmod +x /opt/heat-health-dashboard/ops/*.sh
```

### 1.3 Write `.env`

**LXC.**

```sh
cd /opt/heat-health-dashboard
cp .env.example .env
chmod 600 .env
```

Fill in `.env`:

- `TMD_NWP_TOKEN`: the access token of the TMD Weather Forecast API, created on `data.tmd.go.th/nwpapi`, which shows it only once. Type it into the file on the server only. Never paste it in a chat, an issue, a commit or a command line that the shell history keeps. Only the `fetch` service gets it; `web` does not. [Changing the TMD token](#changing-the-tmd-token) says how to replace it.
- `WEATHERAPI_KEY`: the key of a WeatherAPI.com account on the Free plan, for the day after tomorrow only. Only the `fetch` service gets it. While it is empty, that day shows "ไม่มีข้อมูล" and everything from TMD works as usual. Use a separate account for each deployment ([The WeatherAPI key](#the-weatherapi-key)).
- `FORECAST_DAYS`: leave `2`. The page shows at most 2 days after today.
- `CLOUDFLARE_TUNNEL_TOKEN`: the token from 1.5.
- `SITE_URL`: the dashboard's public address, `https://heat.example.org`, with no trailing slash. The Dashboard Image prints it. While it is empty, no Dashboard Image is made.
- `DATABASE_PATH` is for development only. `compose.yaml` ignores it.

`.env` holds the tokens and the key, so it stays mode 600. Check with `stat -c '%a %U' .env`, which must print `600 root`.

Never paste the output of `docker compose config`: it prints the values from `.env`. To check the files, run `docker compose config --quiet`, which prints nothing when they are valid.

### 1.4 Write the image tag

`compose.yaml` names two images, both with the tag `IMAGE_TAG` in `.env`:

- The app image, `ghcr.io/rawinan-soma/heat-health-dashboard`. `web`, `fetch` and `backup` run it.
- The job image, `ghcr.io/rawinan-soma/heat-health-dashboard/dashboard-image`. It holds Chromium, which only this job needs, so the app image stays without it.

In `.env`, set `IMAGE_TAG` to a published tag: `sha-` and the first 7 characters of a commit on `main` whose CI run passed, such as `IMAGE_TAG=sha-1a2b3c4`. CI publishes both images with that tag. You write it by hand only here; later [the deploy job](#4-deploy-and-upgrade) does. While `IMAGE_TAG` is empty, `compose.yaml` names `sha-0000000`, which matches no image, and `docker compose pull` fails.

CI publishes images only for a push to `main`, so the work must reach `main` before its first deploy. GHCR makes a new package private. After the first publish, the repository owner opens each of the two packages on GitHub, `heat-health-dashboard` and `heat-health-dashboard/dashboard-image`, then Package settings, Change visibility, Public. Until then `docker compose pull` fails without a login.

### 1.5 Create the tunnel

The public hostname in this step opens the page to the public. Do not add it before both of [the owner's two checks](#the-owners-two-checks) are ticked and written in [Records](#records).

The dashboard gets its own tunnel, separate from as-dashboard's, on a subdomain of the same domain. In Cloudflare Zero Trust, create a tunnel of type cloudflared and copy its token into `CLOUDFLARE_TUNNEL_TOKEN`. Add a public hostname to it: `heat.example.org`, service type HTTP, URL `web:3000`. The tunnel then sends traffic to `http://web:3000`, the web service's name on the Compose network. No port is opened on the router or on the LXC: `compose.yaml` publishes none.

### 1.6 Start the dashboard

**LXC.**

```sh
docker compose --profile jobs pull
docker compose up -d
docker compose ps -a
```

`ps -a` must show `web` healthy and `cloudflared` healthy. `fetch`, `backup` and `dashboard-image` are not listed: they run only on demand. `--profile jobs` pulls the job image too, which a plain `docker compose pull` leaves out. Without it, the first Dashboard Image job downloads the image and can reach its 5-minute limit. Then check:

- `https://heat.example.org/` shows the page. Before the first fetch it shows the no-data banner, which is right.
- `https://heat.example.org/health` answers 503 with `"problems":["no-forecast","no-data-time","missing-provinces"]` until the first fetch.

### 1.7 Install the timers and the units

**LXC.** Install the two timers, the fetch every hour on the hour and the backup at 02:00 Asia/Bangkok, and the Dashboard Image unit, which the end of each fetch job starts.

```sh
cp ops/systemd/heat-health-*.service ops/systemd/heat-health-*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now heat-health-fetch.timer heat-health-backup.timer
systemctl list-timers 'heat-health-*'
systemctl show -p OnSuccess -p OnFailure heat-health-fetch.service
```

`list-timers` must show the next fetch at the next full hour and the next backup at 02:00, in Thai time. `systemd-analyze calendar '*-*-* *:00:00 Asia/Bangkok'` prints the next fetch time too. `systemctl show` must print `OnSuccess=heat-health-dashboard-image.service` and `OnFailure=heat-health-dashboard-image.service`. Do not enable `heat-health-dashboard-image.service`: it has no timer and no `[Install]` section, and the fetch unit starts it. The command also copies the units of the deploy job. Do not enable `heat-health-deploy.timer` yet: [Install the deploy job](#install-the-deploy-job) does, once the dashboard runs.

### 1.8 Run the smoke test and the first fetch

**LXC.** Do both before you leave the timer to work alone:

1. Run [the TMD smoke test](#the-tmd-smoke-test). It must end with `smoke: ok`. Any other ending means that the token or the network is wrong. Fix it before you go on.
2. Run [the WeatherAPI smoke test](#the-weatherapi-smoke-test), which must end with `smoke: ok` too. If it does not, the page still works, but the day after tomorrow has no data.
3. Wait for the timer at the next full hour, or [run a fetch by hand](#running-a-fetch-by-hand) up to minute 48 of this one.
4. Check that `/health` answers 200, and that the Dashboard Image followed the fetch, as [The Dashboard Image after each fetch job](#the-dashboard-image-after-each-fetch-job) says.

Today shows no data, and `/health` answers 503, when TMD's forecast starts after 10:00 today: a day needs every hour from 10:00 to 18:00. The next day fills by itself.

#### The TMD smoke test

**LXC.** This asks the real TMD for the hours it has and for one Point's forecast, with the token in `.env`. It writes nothing:

```sh
docker compose run --rm --no-deps fetch node src/lib/server/fetch/smoke-tmd.ts
```

On a developer machine, `pnpm smoke:tmd` with `TMD_NWP_TOKEN` in the shell does the same; never run it in CI. It sends three requests at most. TMD allows 60 a minute for the whole account, and a fetch job uses almost all of them, so do not run the smoke test while one runs. It prints:

- the first and last hour TMD has;
- how many hours each request got. Today can have fewer than 24, because TMD's forecast starts part-way through the day;
- for each day, the hour with the highest Heat Index, with its temperature and humidity;
- `smoke: ok`, and it exits 0.

Otherwise it exits 1 and says why, and never prints the token:

| The output                                                         | What to do                                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `TMD_NWP_TOKEN is not set`                                         | Put the token in `.env`.                                                            |
| `HTTP 401: the token is wrong or expired`                          | [Change the token](#changing-the-tmd-token).                                        |
| `HTTP 429: over the rate limit`                                    | Something else used the account's 60 requests. Wait a minute and run it again.      |
| `request timed out`, `request failed` or another HTTP status       | The network or TMD has a problem. Run it again later.                               |
| `malformed response`                                               | TMD changed its answer. The client (`src/lib/server/fetch/tmd.ts`) needs a change.  |
| `TMD has nothing for today or the next two days`, `TMD sent no hours` | TMD has not published a current forecast. Run it again later.                    |

#### The WeatherAPI smoke test

**LXC.** This asks the real WeatherAPI for one Point's forecast, with the key in `.env`. It writes nothing:

```sh
docker compose run --rm --no-deps fetch node src/lib/server/fetch/smoke-weatherapi.ts
```

On a developer machine, `pnpm smoke:weatherapi` with `WEATHERAPI_KEY` in the shell does the same; never run it in CI. It uses one request of the monthly quota and can run beside a fetch job. It prints how many days the answer has, how many hours of the day after tomorrow, whether every hour from 10:00 to 18:00 is there, and that day's hottest hour. It ends with `smoke: ok` and exits 0 only when those hours are complete. Otherwise it exits 1 and says why, and never prints the key:

| The output says                                      | What to do                                                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The key is not set                                   | Put it in `.env`.                                                                                                                       |
| HTTP 401 or 403                                      | The key is wrong or disabled, or the month's quota is used up (code 2007). See [The WeatherAPI key](#the-weatherapi-key).                |
| Fewer than three days, or hours from 10:00 to 18:00 missing | Run it again later. If it stays, the plan may have changed: check it on weatherapi.com.                                          |
| A timeout, a failed request or another HTTP status   | The network or WeatherAPI has a problem. Run it again later.                                                                            |

### 1.9 Schedule the nightly snapshot

**host.** In Datacenter, Backup, add a job for LXC `220`: at 03:00, mode Snapshot, storage `backup-store`, retention keep-last 7. The 03:00 snapshot then holds the 02:00 backup in the `backups` volume.

> ⚠️ **The snapshot also holds the live database, and so WeatherAPI values.** WeatherAPI's terms allow a forecast to be kept for at most 24 hours. The nightly backup leaves these values out, but a snapshot copies the whole LXC and keeps them for its retention, here 7 nights. This is not solved. The owner decides what to do and writes it in [Records](#weatherapi) (ADR 0008).

Check that the host's time zone is Asia/Bangkok too (`timedatectl`), or shift the time.

### 1.10 Set up the uptime monitor

In UptimeRobot (free plan), add a monitor:

- Type HTTP(s), URL `https://heat.example.org/health`, interval 5 minutes.
- Alert contact: the operator's email. It is set in UptimeRobot only and never written into this repository.

`/health` answers 503 when any of the causes below holds, and 200 otherwise. All of them are about TMD's data. A WeatherAPI failure never changes `/health`, so look for it in the log ([section 3](#3-the-fetch-job)). The body's `problems` names every cause that holds, in this order:

| Name                | The cause                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `no-forecast`       | Every Point's last fetch is more than 24 hours old, or there was none. The page shows the no-data banner.        |
| `no-data-time`      | No hour has ever got 67 of the 77 Points, so the page shows no data time.                                      |
| `stale`             | The data time is more than 3 hours old.                                                                        |
| `missing-provinces` | More than 10 Provinces have no data today. A Province also has none when its day lacks any hour from 10:00 to 18:00. |

Several often hold at once. Before the first fetch the body names `no-forecast`, `no-data-time` and `missing-provinces`. When fetches have failed for over 24 hours, it names `no-forecast`, `stale` and `missing-provinces`. `no-data-time` and `stale` never come together.

The data time is the hour of a fetch, not the minute it ended. So one failed hour raises no alarm: the data time is then at most 2 hours, 58 minutes and 35 seconds old. After two failed hours in a row, `/health` answers 503 from the next full hour until that hour's job has 67 Points, about 2.6 minutes later when TMD answers again. The monitor can miss a 503 that short.

On a 503, read `problems`, then the fetch job's log ([section 3](#3-the-fetch-job)):

- **`no-forecast`, `no-data-time` or `stale`.** The fetch job has not delivered, or got fewer than 67 Points each hour. The log says why.
- **`missing-provinces` alone, and the last `fetch: run` line says `partial` or `failed`.** Requests failed. The `fetch: point` lines give the reasons. The job tries again by itself, and so does the next hour's.
- **`missing-provinces` alone, and that line says `ok`.** Every request succeeded, but today lacks an hour from 10:00 to 18:00, as on the first day when TMD's forecast starts after 10:00. A fetch by hand does not help. Run [the smoke test](#the-tmd-smoke-test) once the job has ended: it prints the first and last hour TMD has.

## 2. Before the first release

Check that both of [the owner's two checks](#the-owners-two-checks) are ticked and written in [Records](#records). Run [the release checklist](#6-release-checklist) and [a restore test](#5-restore-a-backup), and record both.

## 3. The fetch job

`heat-health-fetch.timer` starts `heat-health-fetch.service` every hour on the hour, Asia/Bangkok. The service runs `docker compose run --rm -T fetch`: one fetch job in a new container from the image in `compose.yaml`, which exits when the job ends. Its output goes to the journal:

```sh
journalctl -u heat-health-fetch.service --since today
systemctl status heat-health-fetch.service
```

A job belongs to the Scheduled Slot of the hour in which it starts, and makes attempts for it:

- Each attempt asks TMD for today and the next two days of every Point the slot still lacks, and logs one line when it ends: `fetch: run <id> attempt <n> <ok|partial|failed>, <points> of 77 points, <points> fetched`. A line that starts `fetch: point` names a Point that failed and why. No line holds the token.
- A healthy attempt takes about 2.6 minutes, because TMD allows 60 requests a minute.
- While the slot lacks a Point, the job waits 5 minutes and tries again, up to three attempts in all. No attempt starts after minute 48, so a job always ends by minute 58:35, before the next hour.
- Beside this, the same job asks WeatherAPI for the day after tomorrow, one request for each Point that still lacks it in this slot. The next part describes it.
- A Point that failed keeps its last values on the page until they are 24 hours old. Each attempt starts with another Point, so when TMD is too slow for all 77, the ones left over change from hour to hour.

### The WeatherAPI part of a fetch job

Its log lines start with `fetch: weatherapi`, and none holds the key:

```sh
journalctl -u heat-health-fetch.service --since today | grep 'fetch: weatherapi'
```

- It has its own attempts, at most three in a slot and 5 minutes apart like TMD's, and none starts after minute 48. An attempt stops asking after 2 minutes.
- A Point succeeds only when the answer has every hour from 10:00 to 18:00 of the day after tomorrow. A Point that failed keeps its last complete value until that is 24 hours old. Then it has no data for that day.
- HTTP 401 or 403 ends this part for the slot. The next hour tries again.
- A slot sends at most 134 requests. After that the log says that the slot has no requests left, and the next hour goes on.
- Without a key the log has one line that says so.
- Whatever happens here, TMD's data, the data time, the banner, `/health` and the job's exit code stay as they are. A job can therefore succeed while the day after tomorrow has no data.
- The Dashboard Image waits until both parts have ended. When WeatherAPI is down, its retries can delay the image to about 16 minutes after the hour.
- After midnight, the trend chart shows a dash for the day after tomorrow until the 00:00 job has stored that day. That is right.

### Exit codes of a fetch job

This is the one place that lists them. They depend on TMD only. `systemctl status` shows the unit failed after any code but 0.

| Code | When                                                                                                                        |
| ---- | --------------------------------------------------------------------------------------------------------------------------- |
| 0    | The slot has at least one Point when the job ends, even if others failed.                                                    |
| 0    | The slot turned the job away, and the job had made no attempt, or another job has made a later one.                          |
| 1    | TMD refused the token (`HTTP 401`), even if some Points were stored.                                                         |
| 1    | The slot has no Point after its last attempt, and this job ran that attempt.                                                 |
| 1    | The job's own attempt got no Point, its retry came too late (after minute 48), and no other job has made a later attempt.    |
| 1    | The job stopped with an error, such as `TMD_NWP_TOKEN is not set`.                                                           |

### Running a fetch by hand

**LXC.** To fetch what this hour's slot still lacks, start the unit. The Dashboard Image job then follows by itself:

```sh
systemctl start heat-health-fetch.service
journalctl -u heat-health-fetch.service -n 20
```

`systemctl start` returns when the job ends. If the timer's job is running, the command waits for that one and starts no second job.

`docker compose run --rm fetch` also works and shows the log in your terminal, but no image follows. Make it afterwards with `systemctl start heat-health-dashboard-image.service` ([Making the image by hand](#making-the-image-by-hand)).

Every job shares one rule, kept in the database, so two jobs never make a fourth attempt or ask TMD for the same Points at once (ADR 0002). The slot turns a job away with one line, `fetch: no attempt for the slot <slot> at <now>: <reason>`, and the job asks TMD for nothing. The times in the line are in UTC, 7 hours behind Thai time:

| The reason                                                         | What to do                                                                              |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `it has every point`                                               | Nothing until the next hour.                                                            |
| `attempt <n> has just finished, the next may start at <time>`      | Run it again at that time.                                                              |
| `attempt <n>, started at <time>, has not finished`                 | Another job is fetching. If it was killed, the slot is free 12 minutes after that time. |
| `it had 3 attempts`                                                | Wait for the next hour.                                                                 |
| `too late for an attempt to end before the next slot`              | Wait for the next hour.                                                                 |

What this means in practice:

- Attempts by hand count toward the slot's three.
- After a reboot, or when you start the timer again, systemd starts one job at once if a slot was missed. After minute 48 that job is turned away as too late.
- The timer's job runs in a container named `heat-health-fetch-timer`. systemd stops it after 58 minutes and 45 seconds, which a job does not reach unless Docker hangs. On that timeout, or on `systemctl stop heat-health-fetch.service`, the unit removes the container. The attempt it was making stays without a status, holds the slot for 12 minutes from its start, and counts toward the three.
- To stop a job that you started with `docker compose run`, press Ctrl-C and check `docker compose ps -a`. Remove a `fetch` container it still lists as running with `docker rm -f <name>`.

### Changing the TMD token

Change the token before it expires, or when the log says `HTTP 401: the token is wrong or expired`. The old one may stop working as soon as you create another, so do all the steps in one go, just after a fetch job has ended.

1. Create a new token on `data.tmd.go.th/nwpapi`. The site shows it only once.
2. **LXC.** Open `/opt/heat-health-dashboard/.env` in an editor and replace the value of `TMD_NWP_TOKEN`.
3. **LXC.** Run [the TMD smoke test](#the-tmd-smoke-test). It must end with `smoke: ok`.
4. If this hour's job failed on the old token, [run a fetch by hand](#running-a-fetch-by-hand) five minutes or more after it ended. Otherwise the next hour's job uses the new token. Nothing needs a restart.
5. Delete the old token on the TMD site, and write the new one's expiry date in [Records](#tmd-token). Never write the token itself there.

### The WeatherAPI key

Use one WeatherAPI.com account for each deployment. The Free plan allows 100,000 requests a month for the whole account, and the limit of 134 requests a slot keeps one server at 99,696 or less in the longest month. Two servers on one account, or a second key of the same account, can pass 100,000. WeatherAPI then answers 403 until midnight UTC on the 1st of the next month, and the day after tomorrow has no data once the last values are 24 hours old. A new account starts with a 7-day trial of a larger plan, so its limits in the first week are not those of the Free plan.

Change the key when `fetch: weatherapi` lines report 401 or 403 and the quota is not the cause, or when the key may have leaked:

1. Create a new key on weatherapi.com, in the same account.
2. **LXC.** Open `/opt/heat-health-dashboard/.env` in an editor and replace the value of `WEATHERAPI_KEY`. Never paste the key in a chat, an issue, a commit or a command line that the shell history keeps.
3. **LXC.** Run [the WeatherAPI smoke test](#the-weatherapi-smoke-test). It must end with `smoke: ok`.
4. Wait for the next hour's job, which uses the new key. Nothing needs a restart.
5. Delete the old key on weatherapi.com.

To stop using WeatherAPI, empty `WEATHERAPI_KEY`. The values already fetched stay on the page until they are 24 hours old.

### The Dashboard Image after each fetch job

When `heat-health-fetch.service` ends, whether it succeeded or failed, systemd starts `heat-health-dashboard-image.service` once (ADR 0005). It must follow every fetch job, because only a run of the job removes an image whose forecast has expired. It runs `docker compose run --rm -T dashboard-image` in a container named `heat-health-dashboard-image-unit`, after a fetch or a start by hand alike. The job opens the page at `http://heat-health-web:3000/dashboard-image` over the Compose network, not through the tunnel, and photographs it. It writes the JPG into the `images` volume, which `web` reads only. The button `บันทึกเป็นภาพ (รอบ HH.MM น.)` then downloads it. Its time, and the one in the file's name, is the hour of the fetch. After a fetch with fewer than 67 Points, the data time on the page and on the image is an earlier hour. The job takes well under a minute; systemd stops it after 5 minutes. After a fetch job that ended late in its hour, it can run beside the next hour's fetch. The image is then still right for its hour. If the job is still running when that fetch ends, systemd starts no second one, and the button says `ภาพยังไม่พร้อม` until the next hour or until you [make the image by hand](#making-the-image-by-hand).

Check that the image followed a fetch, for example after the first fetch and after each deploy:

```sh
journalctl -u heat-health-fetch.service -u heat-health-dashboard-image.service --since today
systemctl status heat-health-dashboard-image.service
docker compose run --rm dashboard-image ls -l /images
```

- After the fetch's last `fetch: run` line, the image unit logs `dashboard-image: heat-health-<date>-<HHMM>.jpg of Fetch Run <id>`, with the run id of that line. `ls` shows that JPG and `dashboard-image.json`. The page then shows the button with that hour, and the button downloads that file.
- `dashboard-image: the page shows no forecast, so no image` means the page has no current data, as before the first fetch. The job exits 0 and the button offers no image.
- Any other ending, such as a Playwright error or `the render page answered 500`, exits 1, and `systemctl --failed` lists the unit. The site stays up and `/health` does not change: the button only shows that the image is not ready. `the render page answered 500` usually means `SITE_URL` is empty in `.env`.

### Making the image by hand

Two runs of the job must never overlap, because each can delete the other's temporary file or JPG. systemd runs at most one start of the unit at a time, and a start while it runs joins that run. So make the image by hand through the unit.

**LXC.** To make the image again without waiting for the next fetch, for example after you fix `SITE_URL`:

```sh
systemctl start heat-health-dashboard-image.service
journalctl -u heat-health-dashboard-image.service -n 20
```

The unit runs `docker compose run --rm -T dashboard-image` and logs the same line as after a fetch. It needs `web` running.

To watch the job in your terminal while you look into a problem, run the Compose command yourself, but only while neither unit runs:

```sh
systemctl is-active heat-health-fetch.service heat-health-dashboard-image.service   # both inactive or failed
docker compose run --rm dashboard-image
```

A fetch job that ends while this runs starts the unit, and the two runs overlap. So run it only after this hour's fetch job has ended, and let it finish before the next full hour.

## 4. Deploy and upgrade

> ⚠️ **Not for the switch from WeatherAPI to TMD.** The first deploy of the TMD version deletes all data fetched so far. Follow [section 8](#8-switch-from-weatherapi-to-tmd) for it.

Nobody logs in to the server for a normal deploy. A person orders a version on GitHub, and the server fetches it (ADR 0009). A merge into `main` alone does not change the live site.

### Order a version

Order a version that CI has published: `sha-` and the first 7 characters of a commit on `main` whose CI run passed. From any machine with `gh`:

```sh
gh workflow run deploy.yml -f version=sha-1a2b3c4
```

Or on GitHub: Actions, Deploy, Run workflow. The workflow checks the version and points the `production` tag of the app image at it. Its summary shows the answer to expect in the next step.

If the workflow stops with `copy these files`, the version needs a new `compose.yaml`, `.env.example` or `ops/`, which reach the server only by hand. Follow [When files on the server change](#when-files-on-the-server-change).

### Check the result

`heat-health-deploy.timer` starts `ops/deploy.sh` every 5 minutes, at minute 4 of the hour first. When the tag names another version than `IMAGE_TAG` in `.env`, the script:

1. checks that 3 GB are free, and pulls both images while the old version still serves the page,
2. makes a backup with `ops/backup.sh`,
3. writes the new tag in `.env` and starts `web`, which applies any new migration,
4. checks that `web` is healthy and that `/health` answers 200. It accepts 503 when the old version did not answer 200 either, because `/health` answers 503 for old or missing TMD data too ([1.10](#110-set-up-the-uptime-monitor)),
5. makes the Dashboard Image again and removes the images of all but the last 3 versions.

See from anywhere which version runs, and compare it with the workflow's summary:

```sh
curl -s https://heat.example.org/_app/version.json
```

If it has not changed after 15 minutes, the server did not deploy the version, or went back. **LXC.** The log says why:

```sh
journalctl -u heat-health-deploy.service --since -1h | grep -v systemd
```

| The log says                    | What it means and what to do                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `running sha-...`               | The deploy worked.                                                                                                                               |
| `failed its check`              | The version did not start or made `/health` worse. The server went back to the version before and refuses this one until you order another. |
| `GB free on /`                  | The disk is too full. The old version still runs. Free some space; the next run tries again.                                                    |
| `could not read`, `could not pull` | GHCR or the network did not answer. The old version still runs, and the next run tries again.                                                |
| `the backup failed`             | The old version still runs. Read the lines above it. The next run tries again.                                                                  |
| `does not start either`         | The old version did not start again and the site may be down. Run `docker compose ps -a` and `docker compose logs web`. The next run tries once more. |

`systemctl --failed` lists `heat-health-deploy.service` for as long as the server does not run the ordered version. No alert covers this, so check the result of each order.

To try a refused version again, order the version that runs now, wait 5 minutes, then order the refused one.

### Go back to an earlier version

Order the earlier version in the same way. Migrations add tables and columns and delete nothing, so an older image still runs on a database that a newer one migrated. The one exception is `0003_drop_weatherapi`, the migration of [the switch to TMD](#8-switch-from-weatherapi-to-tmd): an image from before the switch cannot run on a database it has migrated. If the data itself is wrong, [restore](#5-restore-a-backup) the backup that the deploy made. The log names it on a `backup:` line.

### When files on the server change

The server runs its own copies of `compose.yaml` and `ops/`, so that nothing in the repository can change its commands by itself.

1. Look at what changed in those files between the running commit and the new one.
2. **LXC.** Copy `compose.yaml`, `.env.example`, `ops/` and this runbook of the new commit to `/opt/heat-health-dashboard` ([1.2](#12-copy-the-project-files)). Keep your `.env`, and add any new setting of `.env.example` to it. If `ops/systemd/` changed, copy the units and run `systemctl daemon-reload` as in [1.7](#17-install-the-timers-and-the-units).
3. Order the version, and say that the files are there:

   ```sh
   gh workflow run deploy.yml -f version=sha-1a2b3c4 -F server_files_copied=true
   ```

The deploy job starts only `web`. If `compose.yaml` changed `cloudflared`, run `docker compose up -d` on the LXC after the deploy.

### Install the deploy job

Do this once, when the dashboard already runs, from a machine that reaches the LXC.

1. **host.** Take a snapshot to go back to: `pct snapshot 220 before-deploy-job`.
2. **LXC.** Check the parts the job needs, and note the running version:

   ```sh
   docker buildx version
   df -h /
   grep '^IMAGE_TAG=' /opt/heat-health-dashboard/.env
   ```

   `df` must show more than 3 GB free. The first deploy removes every image of this dashboard but the running version and the new one.
3. **LXC.** Copy `ops/` and this runbook to `/opt/heat-health-dashboard` and make the scripts executable, as in [1.2](#12-copy-the-project-files). If `compose.yaml` on the server is older than the running version, copy that too.
4. Order the version that runs now, so that the first run changes nothing:

   ```sh
   gh workflow run deploy.yml -f version=<IMAGE_TAG of step 2> -F server_files_copied=true
   ```

5. **LXC.** When the workflow has ended, install the units and try the job once by hand:

   ```sh
   cd /opt/heat-health-dashboard
   cp ops/systemd/heat-health-deploy.service ops/systemd/heat-health-deploy.timer /etc/systemd/system/
   systemctl daemon-reload
   systemctl start heat-health-deploy.service && echo 'same version, nothing to do'
   systemctl enable --now heat-health-deploy.timer
   systemctl list-timers heat-health-deploy.timer
   ```

6. **host.** After the first real deploy has worked, remove the snapshot: `pct delsnapshot 220 before-deploy-job`. It holds the live database, and so WeatherAPI values.

### Deploy without GitHub

**LXC.** Stop the timer first, or it brings the ordered version back within 5 minutes. Then do by hand what the script does:

```sh
systemctl stop heat-health-deploy.timer
ops/backup.sh   # note the file it names on its last line
# set IMAGE_TAG in .env to the new sha- tag, then:
docker compose --profile jobs pull
docker compose up -d
docker compose ps -a   # web and cloudflared healthy
systemctl start heat-health-dashboard-image.service
```

Order the same version on GitHub as soon as you can, and then start the timer again: `systemctl start heat-health-deploy.timer`.

## 5. Restore a backup

`ops/backup.sh` runs every night at 02:00 from `heat-health-backup.timer`. It copies the live database with `sqlite3 .backup` while `web` reads and a fetch may write, deletes the WeatherAPI rows from the copy, checks the copy with `PRAGMA integrity_check`, and keeps it in the `backups` volume as `heat-health-<UTC time>.db`. It then deletes the copies older than 30 days. [The deploy job](#4-deploy-and-upgrade) makes a copy in the same way before each deploy. The WeatherAPI rows are left out because the terms allow a forecast to be kept for at most 24 hours. After a restore, the day after tomorrow has no data until the next fetch job. Its log:

```sh
journalctl -u heat-health-backup.service --since -7d
docker compose run --rm --no-deps backup ls -l /backups
```

Each run logs a `start` line, the copy's size with its Fetch Run count, a `done` line and `backup: <file name>`. A failed run has no `done` line, and `systemctl status heat-health-backup.service` shows the unit failed.

> ⚠️ **Not for a backup from before the switch to TMD.** For up to 30 days after the switch, the `backups` volume still holds files with WeatherAPI data. Compare the time in the file's name, which is UTC, with the switch's row in [Records](#switch-to-tmd). The block below refuses such a file and changes nothing, because this version would delete all it holds. Use [the way back](#after-step-5) instead, which restores it with the old version.

To restore a backup into the running LXC, for example after a bad deploy or a damaged database, use the block below. Check first that no deploy is running: `systemctl is-active heat-health-deploy.service` must not print `activating`. The block stops the timers first: a fetch that starts after `docker volume rm` (from the timer, the timer's catch-up after a reboot, or by hand) would create a new empty database in the volume, and `ops/restore.sh` would then refuse; a fetch still running would make `docker volume rm` fail.

> ⚠️ **A restore loses everything fetched after the chosen backup was made.** The next fetch brings back the forecast for today and the next two days, but TMD sends no past hours. A past day whose hours from 10:00 to 18:00 are not all in the backup is gone from the trend for good, and today can show no data until tomorrow. So choose the newest backup that is good. The block first copies the present database out of the volume as it is, even when it is damaged, to a new folder in `/root`. Do not take that copy with `ops/backup.sh`: it refuses a damaged database, and it deletes copies older than 30 days, so it can delete the one you chose.

Put the date and time of the chosen file in place of `DATE-TIME`, then paste the block whole, with its parentheses:

```sh
(
set -euo pipefail
cd /opt/heat-health-dashboard
FILE=heat-health-DATE-TIME.db
ops/restore.sh --check $FILE   # stops here, with nothing changed, if the file cannot be restored
systemctl stop heat-health-fetch.timer heat-health-backup.timer heat-health-deploy.timer
if docker compose ps -a --format '{{.Service}} {{.State}}' | grep -E '^(fetch|backup) running$'; then
	echo 'stop: wait for this job to end, then run the block again' >&2
	exit 1
fi
docker compose stop web
docker compose rm -f web
BEFORE=/root/heat-health-before-restore-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -m 700 $BEFORE
docker compose run --rm --no-deps -T backup tar -cf - -C /data . </dev/null >$BEFORE/data.tar
tar -tvf $BEFORE/data.tar   # lists heat-health.db, unless the volume had none
docker volume rm heat-health-dashboard_data   # deletes the live database
ops/restore.sh $FILE
docker compose up -d
systemctl start heat-health-fetch.timer heat-health-backup.timer heat-health-deploy.timer
echo 'restore done'
)
```

The block stops at the first error, and it has worked only when it prints `restore done`. It deletes the live database only after `ops/restore.sh --check` has accepted the file and the copy in `/root` is made. The copy takes the files as they are and does not open the database, so the block also works when that is damaged or missing. If the copy itself fails, the block stops with nothing deleted: free some disk space, or, when the disk cannot read the database at all, take out the four lines from `BEFORE=` to `tar -tvf` and accept the loss. If the block stops after `check ok`, the timers are stopped and `web` may be too: fix the cause and run the same block again. To give up instead while the `data` volume is still there, run its `docker compose up -d` and `systemctl start` lines.

`data.tar` holds `heat-health.db` and, when they were there, its `-wal` and `-shm` files, which belong together. To look for the lost days, unpack it into an empty folder and open `heat-health.db` with `sqlite3`. Delete the folder in `/root` when nobody needs those days any more. It is a copy of the live database, so it holds WeatherAPI values too: delete it within 24 hours if you can.

`ops/restore.sh` takes the file name as `backup ls` shows it. It checks the copy with `PRAGMA integrity_check`, and prints one line that starts with `restored:` and counts the Fetch Runs and the hours in the copy. It refuses with exit code 3 while `web` runs, while a fetch runs (the timer's or a manual one), while the `data` volume holds a database, or when the copy is from before the switch to TMD. If it refuses because the volume holds a database you did not expect, a fetch ran after `docker volume rm`: run `docker volume rm` again and repeat the restore.

### Restore test

The restore test proves that a nightly snapshot, and the backup inside it, bring the dashboard back. Run it before the first release and again after each major change. It uses a temporary LXC with a new ID, `292`, restored from the newest snapshot of `220`.

The restored LXC is a copy of production, with the production tunnel token, TMD token and WeatherAPI key, and its timers enabled. Start it with its network down, and turn those off before the network comes up.

1. **host.** Restore the newest snapshot as LXC `292` with a new MAC address and its network down:

   ```sh
   pvesm list backup-store --vmid 220
   pct restore 292 backup-store:backup/<newest vzdump-lxc-220 archive> --unique 1 --storage local-lvm
   pct set 292 --onboot 0 --net0 name=eth0,bridge=vmbr0,ip=192.0.2.92/24,gw=192.0.2.1,link_down=1
   pct start 292
   pct enter 292
   ```

2. **LXC 292.** Stop the timers and the containers, and remove the secrets:

   ```sh
   systemctl disable --now heat-health-fetch.timer heat-health-backup.timer heat-health-deploy.timer
   cd /opt/heat-health-dashboard
   docker compose down
   ```

   In `.env`, empty `TMD_NWP_TOKEN`, `WEATHERAPI_KEY` and `CLOUDFLARE_TUNNEL_TOKEN`.

3. **LXC 292.** Restore the newest nightly backup into an empty `data` volume, as above:

   ```sh
   docker compose run --rm --no-deps -T backup ls -l /backups </dev/null
   docker volume rm heat-health-dashboard_data
   ops/restore.sh <newest backup>
   docker compose up -d web
   docker compose exec web node -e "fetch('http://127.0.0.1:3000/health').then(async (r) => console.log(r.status, await r.text()))"
   ```

   `/health` answers with `dataTime` the latest hour before 02:00 that got at least 67 of the 77 Points. It answers 503 with `stale` when that is more than 3 hours before now, which is expected in a test: after about 04:00 every restore of the 02:00 backup is that old. From a day after the backup, `problems` also names `no-forecast` and `missing-provinces`. The body proves the data is back. Compare the Fetch Run count that `restore.sh` printed with production: **LXC 220** `docker compose run --rm --no-deps backup sqlite3 -readonly /data/heat-health.db 'SELECT count(*) FROM hourly_fetch_run'`. Runs after 02:00 are not in the backup.

4. **host.** Remove the temporary LXC: `pct stop 292 && pct destroy 292 --purge`.
5. Record the date, the snapshot and the result in [Records](#records).

The developer's machine runs the same backup and restore, with made-up data, through `control.ts backup` in the verify skill.

## 6. Release checklist

Before each GitHub Release, do these and write the results in the release notes:

1. **The owner's two checks.** [Records](#records) has the token's expiry date, which has not passed, and TMD's answer that its terms allow the page and the image ([the owner's two checks](#the-owners-two-checks)).
2. **Smoke tests.** **LXC.** [The TMD smoke test](#the-tmd-smoke-test) and [the WeatherAPI smoke test](#the-weatherapi-smoke-test) both end with `smoke: ok`. Record the hours they printed, never the token or the key.
3. **Lighthouse.** In Chrome DevTools, Lighthouse, mode Navigation, device Mobile, on `https://heat.example.org/`. Record the Performance, Accessibility, Best practices and SEO scores.
4. **Accessibility by hand.**
   - Keyboard only: Tab reaches every Province name in the ranking, Enter or Space pins its tooltip on the map, Escape closes it, and the focus is always visible. "ดูเพิ่มเติม" opens the list of all 77 Provinces, Enter on a name closes it and pins that Province, and Escape closes it, keeps the pin and returns the focus to the button.
   - Screen reader (NVDA on Windows, or VoiceOver on iPhone): the heading, the data time, the number of Provinces at each of the four levels, the averages card, the hottest card, the Province Ranking, the notes under the trend chart, each Region's value and level, an explanation dialog and its close button, every Province's level in the table, the shade note under the legend, the advice and the emergency text that ends with "โทร 1669" are read. The map itself is skipped.
   - Zoom to 200% and a 360 px wide screen: nothing is cut off and the page does not scroll sideways.

   Record who checked, with which browser and reader, and what failed.
5. **Health.** `https://heat.example.org/health` answers 200 after the latest slot.

## 7. Weekly check

Once a week. UptimeRobot alerts only on `/health`, so this check is how a failed backup or a full disk is found.

1. **Timers. LXC.** `systemctl list-timers 'heat-health-*'`: all three have a next and a last run. `systemctl --failed`: no `heat-health-*` unit. If `heat-health-deploy.service` is there, the server does not run the ordered version ([section 4](#check-the-result)).
2. **Fetch log. LXC.** `journalctl -u heat-health-fetch.service --since -7d | grep -c 'fetch: run .* ok,'`: close to 168, one for each hour of the week. Fewer means slots that stayed short of a Point. The same command with `grep 'fetch: run'` lists every attempt, and with `grep 'fetch: weatherapi'` the WeatherAPI part, which no alert covers. `journalctl -u heat-health-dashboard-image.service --since -7d | grep 'dashboard-image:'`: one image after each fetch job.
3. **Backups. LXC.** `docker compose run --rm --no-deps backup ls -l /backups`: one copy for each of the last 30 nights and one for each deploy, the newest night from this morning, sizes not smaller than before without a reason.
4. **Snapshots. host.** `pvesm list backup-store --vmid 220`: 7 snapshots, the newest from this morning.
5. **TMD token.** Compare its expiry date in [Records](#tmd-token) with today, and [change it](#changing-the-tmd-token) before that date.
6. **Disk.** **LXC** `df -h /` and `docker system df`. **host** `pvesm status` for `backup-store`. Act before either passes 80% used. The database grows only by the hours of past days; review it when the file passes 1 GB (`docker compose run --rm --no-deps backup ls -l /data`).
7. **Health. LXC.** `docker compose ps -a`: `web` and `cloudflared` healthy.

## 8. Switch from WeatherAPI to TMD

This is for a server that runs a version that fetches everything from WeatherAPI at 06:00 and 18:00. It is not about this version's own use of WeatherAPI, which is only for the day after tomorrow and needs no switch. A new server starts with [section 1](#1-first-install). Keep the order of the steps: up to step 4 nothing is lost, and you can stop and [go back](#83-go-back-to-weatherapi) at any point.

> ⚠️ **Starting the new version deletes the old data.** When `web` or a fetch job of the new version first opens the database, its migration `0003_drop_weatherapi` drops the old version's three tables: `forecast_hour` with every WeatherAPI forecast, `history_hour` with all history, and `fetch_run` with the fetch log. The trend chart starts again from nothing and gains one day per day; TMD has no past days to fill it with. **Do not start without the owner's order.** The only way back is the backup of step 2, with the old image and the old files.

> ⚠️ **Read this section and fill in [Records](#records) in a copy that is not on the server.** Step 3 replaces the runbook on the server, and the way back puts the old one there again, which does not have this section.

> ⚠️ **If the deploy job is installed, stop it first**, with `systemctl disable --now heat-health-deploy.timer`, and check that `systemctl is-active heat-health-deploy.service` does not print `activating`. It would change `IMAGE_TAG` back in the middle of these steps. Enable it again only when the version that then runs is also the one [ordered on GitHub](#order-a-version). It cannot run a version from before the switch.

How the command blocks work:

- Each block works in a new shell, so you can go on after a lost connection. Where a block holds `DATE-TIME` or `sha-NEW`, put in the date and time that step 2 of the switch printed, or the new tag.
- Paste a block whole, with its parentheses. It stops at the first error. A block has worked only when it prints its last line, such as `step 2 done`. Otherwise read the error, fix the cause and run the same block again, unless the step says something else.

### 8.1 Checks before the switch

The operator does not start until all are ticked and written in [Records](#records).

- [ ] **The token's lifetime and TMD's terms.** Both of [the owner's two checks](#the-owners-two-checks) are ticked.
- [ ] **The order.** The owner orders the switch, knowing that it deletes the old data.

**Switch in the morning.** Start early enough that the fetch of step 6 ends before 10:00. A day has a value only with every hour from 10:00 to 18:00, and TMD sends only the hours from the start of its current forecast. After a switch later in the day those hours can be gone for good. The page then shows no data for today, and `/health` answers 503, until the next day.

### 8.2 Switch

Run every command on the **LXC**, as root. The whole switch takes about half an hour. The page shows the no-data banner from step 5 until step 6 ends, and UptimeRobot may send an alert meanwhile.

If you stop before step 5 and go on another day, [go back](#before-step-5) first and begin again at step 1, so that the backup holds the newest data.

#### Step 1: stop the timer

```sh
systemctl disable --now heat-health-fetch.timer
systemctl is-active heat-health-fetch.service heat-health-dashboard-image.service   # both inactive or failed
cd /opt/heat-health-dashboard && docker compose ps -a   # no fetch container
```

`disable` and not only `stop`: an enabled timer comes back with a reboot. If a unit says `activating`, wait until it ends.

#### Step 2: back up the database and keep the copy apart

The nightly backup deletes old files, the old version all but the newest 7 and this one those older than 30 days. So a copy that stays in the `backups` volume does not last. This block keeps one outside it, together with the project folder and the units of the running version. Every run makes a new folder, so a second switch never mixes its files with those of the first:

```sh
(
set -euo pipefail
cd /opt/heat-health-dashboard
# Only the old version's files belong in the folder.
if grep -q 'TMD_NWP_TOKEN:' compose.yaml; then echo 'stop: compose.yaml is already the new version' >&2; exit 1; fi
if grep -q '^TMD_NWP_TOKEN=.' .env; then echo 'stop: .env is already changed for TMD' >&2; exit 1; fi
KEEP=/root/heat-health-before-tmd-$(date +%Y%m%d-%H%M%S)
mkdir -m 700 $KEEP $KEEP/units
cp -a /opt/heat-health-dashboard $KEEP/project
cp -a /etc/systemd/system/heat-health-* $KEEP/units/
ops/backup.sh | tee $KEEP/backup.log
BACKUP=$(sed -n 's/^backup: //p' $KEEP/backup.log)
docker compose run --rm --no-deps -T backup cat /backups/$BACKUP >$KEEP/$BACKUP
# The old version shows a forecast for 24 hours after its slot's first fetch.
docker compose run --rm --no-deps -T backup sqlite3 -readonly /backups/$BACKUP "
  SELECT coalesce(strftime('%Y-%m-%d %H:%M', min(fetched_at) + 86400, 'unixepoch', '+7 hours'), 'no forecast')
  FROM forecast_hour WHERE scheduled_slot = (SELECT max(scheduled_slot) FROM forecast_hour)
" >$KEEP/forecast-shown-until
# The checksum of the file in the volume, then the same of the copy.
docker compose run --rm --no-deps -T backup sh -c 'cd /backups && sha256sum "$1"' sh $BACKUP >$KEEP/SHA256SUMS.partial
(cd $KEEP && sha256sum -c SHA256SUMS.partial)
mv $KEEP/SHA256SUMS.partial $KEEP/SHA256SUMS
grep '^IMAGE_TAG=' .env
echo "forecast shown until $(cat $KEEP/forecast-shown-until), Thai time"
echo "step 2 done: $KEEP"
)
```

- Write the folder's name, the backup file's name and the old `IMAGE_TAG` in [Records](#records). The folder's name ends with the `DATE-TIME` that the later blocks need.
- A folder without `SHA256SUMS` is from a run that stopped part-way. Do not use it. Delete it by its exact name once another run has ended with `step 2 done`.
- If the block says that a file is already changed, step 3 has begun. Use the folder that step 2 made before it.
- The folder holds the old `.env` with its secrets, so it is closed to other users.
- The old images stay on GHCR. Do not run `docker image prune -a` while you may still go back.

#### Step 3: put in the new files and the token

1. Copy `compose.yaml`, `.env.example`, `ops/` and this runbook of the new version into `/opt/heat-health-dashboard`, as in [1.2](#12-copy-the-project-files). Do not copy the units to `/etc/systemd/system` yet.
2. In `.env`, add `TMD_NWP_TOKEN` with the token, keep `WEATHERAPI_KEY`, which the new version uses for the day after tomorrow, and set `FORECAST_DAYS` to `2`. **Leave `IMAGE_TAG` as it is**: the new tag is what starts the new version.
3. Check the files:

   ```sh
   cd /opt/heat-health-dashboard
   docker compose config --quiet   # prints nothing
   stat -c '%a %U' .env            # 600 root
   ```

#### Step 4: run the smoke test with the new image

Write the new tag on the command line and not in `.env`. It then counts for these two commands only, and the old version keeps running:

```sh
(
set -euo pipefail
cd /opt/heat-health-dashboard
export IMAGE_TAG=sha-NEW
docker compose --profile jobs pull
docker compose run --rm --no-deps fetch node src/lib/server/fetch/smoke-tmd.ts
)
```

The smoke test does not open the database. Go on only when both hold:

- It ends with `smoke: ok`. For any other ending, see [the table](#the-tmd-smoke-test).
- The first hour on its line `smoke: TMD has ... to ...` is today at 10:00 or earlier. If it is later, today would have no value. [Go back](#83-go-back-to-weatherapi) and switch on another morning.

#### Step 5: deploy

> ⚠️ **The next commands delete the old data**, the tables `forecast_hour`, `history_hour` and `fetch_run`. Check first that you have the owner's order, that step 2 ended with `step 2 done`, and that the smoke test passed.

1. In `.env`, set `IMAGE_TAG` to the new tag.
2. Install the new units and start the new version. The block checks the copy of step 2 once more before it changes anything:

   ```sh
   (
   set -euo pipefail
   cd /opt/heat-health-dashboard
   KEEP=/root/heat-health-before-tmd-DATE-TIME
   (cd $KEEP && sha256sum -c SHA256SUMS)
   cp ops/systemd/heat-health-*.service ops/systemd/heat-health-*.timer /etc/systemd/system/
   systemctl daemon-reload
   docker compose up -d
   docker compose ps -a   # web and cloudflared healthy
   echo 'step 5 done'
   )
   ```

3. Remove the old version's Dashboard Image. The page has no data yet, so the job makes no image and deletes the old one. Its log must say `dashboard-image: the page shows no forecast, so no image`:

   ```sh
   systemctl start heat-health-dashboard-image.service
   journalctl -u heat-health-dashboard-image.service -n 20
   ```

   If it fails, go on. The page offers an image only when its run and its hour are those of the latest fetch, and the image of step 6 replaces the old one.

The page shows the no-data banner, and `/health` answers 503. Both are right until step 6 ends.

#### Step 6: fetch once

Start it before minute 48 of the hour; after that, wait for the next full hour. The command returns when the job ends, after about 3 minutes. If the connection drops, the job goes on:

```sh
systemctl start heat-health-fetch.service
journalctl -u heat-health-fetch.service -n 20
```

The last `fetch: run` line must say at least `67 of 77 points`. The next hour's job gets the rest. With fewer, the page shows no data time; read the reasons in the log, and [go back](#83-go-back-to-weatherapi) if TMD does not recover.

#### Step 7: check the page and /health

- `https://heat.example.org/` shows today's values on the map and the cards, and the data time of this hour. The trend chart has no past days yet.
- `https://heat.example.org/health` answers 200.
- The Dashboard Image followed the fetch, as [The Dashboard Image after each fetch job](#the-dashboard-image-after-each-fetch-job) says.

#### Step 8: start the timer

```sh
systemctl enable --now heat-health-fetch.timer
systemctl is-enabled heat-health-fetch.timer   # enabled
systemctl list-timers 'heat-health-*'          # the next fetch at the next full hour
```

Expect one job at once. systemd counts from the last time the timer itself started the job, so the fetch of step 6 does not count. If a full hour has passed since that time, the timer has missed an hour and catches up. The job then fetches the Points that this hour still lacks, or logs one `fetch: no attempt` line. Both are right. After the next full hour, check that hour's `fetch: run` line in the journal.

Keep the folder of step 2 until the owner says that there is no way back any more. The nightly snapshots hold it too. Then delete it. Keep the WeatherAPI key: this version uses it for the day after tomorrow.

### 8.3 Go back to WeatherAPI

Use the folder of the last switch, `/root/heat-health-before-tmd-DATE-TIME`, from [Records](#records). This lists the folders on the server, each with the time until which the old version can show its forecast:

```sh
grep -H . /root/heat-health-before-tmd-*/forecast-shown-until
```

#### Before step 5

This is for when no command of step 5 has run. Nothing has been deleted. If step 2 never ended with `step 2 done`, nothing has changed either, and `systemctl enable --now heat-health-fetch.timer` is all you need. Otherwise put the old files back and start the timer:

```sh
(
set -euo pipefail
cd /opt/heat-health-dashboard
KEEP=/root/heat-health-before-tmd-DATE-TIME
(cd $KEEP && sha256sum -c SHA256SUMS)
cp -a $KEEP/project/. /opt/heat-health-dashboard/
grep '^IMAGE_TAG=' .env   # the old tag
docker compose up -d
systemctl enable --now heat-health-fetch.timer
echo 'the old version is back'
)
```

#### After step 5

This is for when any command of step 5 has run. The old version needs its own database, image, `compose.yaml`, `.env` and units. Put back all of them, not only the image tag.

> ⚠️ **This deletes everything fetched from TMD since the switch**, the days it added to the trend chart included. The old version cannot read that data. Step 1 below keeps a copy of it. After a later switch to TMD, [a restore](#5-restore-a-backup) can bring that copy back, once the file is in the `backups` volume again as in step 3 below.

**When to go back.** The old version shows the backup's forecast until the time in `forecast-shown-until`, 24 hours after it was fetched.

- **Before that time**, go back now. The page shows the old forecast as soon as `web` starts. `/health` can answer 503 with `stale` until the next fetch, because the old version's limit is 13 hours.
- **After that time**, the page shows the no-data banner until the old version fetches, which it does only at 06:00 and 18:00. Unless the TMD version shows nothing useful either, start about half an hour before one of those.

The page is down from step 2 until step 3 ends.

1. Stop both timers, so that neither they nor a reboot starts a job on the half-restored data:

   ```sh
   systemctl disable --now heat-health-fetch.timer heat-health-backup.timer
   systemctl is-active heat-health-fetch.service heat-health-dashboard-image.service heat-health-backup.service   # none activating
   cd /opt/heat-health-dashboard && docker compose ps -a   # no fetch or backup container
   ```

   If a unit says `activating`, wait until it ends. Then check the old copy, get the old images while the page is still up, and keep a copy of the TMD data:

   ```sh
   (
   set -euo pipefail
   cd /opt/heat-health-dashboard
   KEEP=/root/heat-health-before-tmd-DATE-TIME
   (cd $KEEP && sha256sum -c SHA256SUMS)
   (cd $KEEP/project && docker compose --profile jobs pull)
   TMD=/root/heat-health-tmd-$(date +%Y%m%d-%H%M%S)
   mkdir -m 700 $TMD
   ops/backup.sh | tee $TMD/backup.log
   BACKUP=$(sed -n 's/^backup: //p' $TMD/backup.log)
   docker compose run --rm --no-deps -T backup cat /backups/$BACKUP >$TMD/$BACKUP
   docker compose run --rm --no-deps -T backup sh -c 'cd /backups && sha256sum "$1"' sh $BACKUP >$TMD/SHA256SUMS.partial
   (cd $TMD && sha256sum -c SHA256SUMS.partial)
   mv $TMD/SHA256SUMS.partial $TMD/SHA256SUMS
   echo "step 1 done: the TMD data is in $TMD"
   )
   ```

   If the log of `ops/backup.sh` says `no TMD data, from before the switch`, the new version has never opened the database. Nothing has been deleted, and the copy in the new folder holds only WeatherAPI data. Put the old units back, and then do [Before step 5](#before-step-5) instead of the steps below:

   ```sh
   (
   set -euo pipefail
   cp -a /root/heat-health-before-tmd-DATE-TIME/units/. /etc/systemd/system/
   systemctl daemon-reload
   systemctl enable --now heat-health-backup.timer
   echo 'the old units are back'
   )
   ```

   If the log gives a number of fetch runs, go on, but only after `step 1 done`. Write the folder's name in [Records](#records). Up to here nothing is lost: to stay with TMD after all, run `systemctl enable --now heat-health-fetch.timer heat-health-backup.timer`.

2. Remove the database, and put the old files and units back. After an interruption in this step or in step 3, at any point, begin again here and not at step 1. Both copies are outside the volume, so this block is safe to repeat:

   ```sh
   (
   set -euo pipefail
   cd /opt/heat-health-dashboard
   KEEP=/root/heat-health-before-tmd-DATE-TIME
   (cd $KEEP && sha256sum -c SHA256SUMS)
   docker compose stop web
   docker compose rm -f web
   docker volume rm -f heat-health-dashboard_data   # deletes the TMD data
   cp -a $KEEP/project/. /opt/heat-health-dashboard/
   cp -a $KEEP/units/. /etc/systemd/system/
   systemctl daemon-reload
   grep '^IMAGE_TAG=' .env   # the old tag
   echo 'step 2 done'
   )
   ```

3. Put the backup file back in the `backups` volume, which may have dropped it, restore it with the old image, and start the old version:

   ```sh
   (
   set -euo pipefail
   cd /opt/heat-health-dashboard
   KEEP=/root/heat-health-before-tmd-DATE-TIME
   BACKUP=$(basename $KEEP/heat-health-*.db)
   docker compose run --rm --no-deps -T backup sh -c 'cat >"/backups/$1"' sh $BACKUP <$KEEP/$BACKUP
   ops/restore.sh $BACKUP   # prints restored: <n> fetch runs, <n> history hours
   docker compose up -d
   systemctl enable --now heat-health-fetch.timer heat-health-backup.timer
   systemctl list-timers 'heat-health-*'   # the next fetch at 06:00 or 18:00
   echo 'step 3 done'
   )
   ```

4. Make the Dashboard Image again. The one in the `images` volume shows TMD data, and the old page could offer it as its own:

   ```sh
   systemctl start heat-health-dashboard-image.service
   journalctl -u heat-health-dashboard-image.service -n 20
   ```

   The log must end with `dashboard-image: heat-health-<date>-<HHMM>.jpg of Fetch Run <id>`, or, when the old forecast has expired, with the old version's `dashboard-image: the page shows no Forecast Set, so no image`. Either way the TMD image is gone.

   If the job fails, remove the TMD image by hand. The button then says `ภาพยังไม่พร้อม`, and the page and `/health` do not change:

   ```sh
   docker compose run --rm --no-deps -T dashboard-image sh -c 'rm -f /images/dashboard-image.json /images/*.jpg /images/.*.tmp && ls -A /images'   # prints nothing
   ```

   Then read the error in the log and fix its cause, as [The Dashboard Image after each fetch job](#the-dashboard-image-after-each-fetch-job) says in your copy of this runbook. Start the unit again, or leave it to the old version's next fetch, which starts it too. Go on with part 5 meanwhile.

5. Follow the old version's own runbook, now back in the project folder. The old version's `/health` differs from the one in [1.10](#110-set-up-the-uptime-monitor): `stale` means over 13 hours, there is no `no-data-time`, `no-forecast` hides `stale`, and the body has `fetchedAt` in place of `dataTime`. UptimeRobot reads only the status code, so its monitor stays as it is. In the hour after 06:00 or 18:00, run `systemctl start heat-health-fetch.service`; it does no harm if the timer has started that fetch already. Fill the past days of the trend, then check the page and `/health`.

The TMD days stay out of the old version's chart. Its backfill asks WeatherAPI for the five past days, and the WeatherAPI plan decides how many of them it answers.

## Records

Keep the filled-in copy of this runbook outside the server: an upgrade or a switch replaces the one there.

### TMD token

Never write the token itself here.

| Created | Expires | Checked by | Who changes it |
| ------- | ------- | ---------- | -------------- |

### TMD's terms

TMD's answer to [the owner's second check](#the-owners-two-checks), for a first install and for a switch.

| Date | Asked by | Public page and Dashboard Image allowed | How to name the source | Where the answer is kept |
| ---- | -------- | --------------------------------------- | ---------------------- | ------------------------ |

### WeatherAPI

Never write the key itself here. The last column is the owner's decision on the [vzdump snapshots](#19-schedule-the-nightly-snapshot).

| Account created | Plan | Used by (one server) | Who changes the key | Decision on the snapshots, by whom and when |
| --------------- | ---- | -------------------- | ------------------- | ------------------------------------------- |

### Switch to TMD

One row for each switch and for each way back. Fill it in outside the server ([section 8](#8-switch-from-weatherapi-to-tmd)).

| Date | Ordered by, and when | Folder in `/root` | Backup file | Old `IMAGE_TAG` | Result | By |
| ---- | -------------------- | ----------------- | ----------- | --------------- | ------ | -- |

### Restore tests

| Date | Snapshot | Result | By |
| ---- | -------- | ------ | -- |

### Releases

The release checklist results go in each GitHub Release's notes.
