# Operator runbook

This runbook is for the operator (ผู้ดูแลระบบ), who installs and runs the heat health dashboard on the Proxmox server. It covers the first install, the Cloudflare Tunnel, the uptime monitor, the fetch job and its timer, the Dashboard Image job that follows each fetch job, deploys and upgrades, the nightly backup, restoring a backup, the release checklist and the weekly check. It follows the deploy of `rawinan-soma/as-dashboard`: Docker Compose in an LXC, an image built by CI and published to GHCR, a Cloudflare Tunnel, a nightly backup inside the LXC and a nightly vzdump snapshot of it.

The operator does every Proxmox, Cloudflare and UptimeRobot step by hand. Nothing in this repository logs in to the server, and GitHub holds no key to it. The WeatherAPI key, the TMD token, the tunnel token and the alert email never go into the repository, CI or a log.

> ⚠️ **Not run on the real server yet.** The Compose project, the fetch job, the backup and the restore have run only on the developer's machine, against a fake WeatherAPI (the verify skill, `.claude/skills/verify/features/deploy.md`). The first install below is the first real run, so do every check it lists. The Proxmox, Cloudflare and UptimeRobot steps were not run while this runbook was written; check them against the versions you have.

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

### 1.1 Create the LXC

**host.** Create an unprivileged LXC with nesting and keyctl, which Docker needs. For example, from a Debian template:

```sh
pct create 220 local:vztmpl/<debian template>.tar.zst --hostname heat-health \
  --unprivileged 1 --features nesting=1,keyctl=1 \
  --cores 1 --memory 1024 --rootfs local-lvm:10 \
  --net0 name=eth0,bridge=vmbr0,ip=192.0.2.20/24,gw=192.0.2.1 --onboot 1
pct start 220
```

**LXC.** Install Docker Engine with its Compose plugin from Docker's own apt repository (Docker's install guide for Debian), then check:

```sh
docker compose version
systemctl --version
```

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

- `WEATHERAPI_KEY`: the WeatherAPI.com key. Type it into the file on the server only. Never paste it in a chat, an issue, a commit or a command line that the shell history keeps.
- `TMD_NWP_TOKEN`: the access token of the TMD Weather Forecast API, created on `data.tmd.go.th/nwpapi`, which shows it only once. Type it the same way. Only [the TMD smoke test](#the-tmd-smoke-test) and [the TMD fetch](#fetching-tmd-by-hand) read it: the scheduled fetch job still reads WeatherAPI, so you may leave it empty.
- `FORECAST_DAYS`: leave `2`. The Free plan allows 2 days after today.
- `CLOUDFLARE_TUNNEL_TOKEN`: the token from 1.5.
- `SITE_URL`: the dashboard's public address, `https://heat.example.org`, with no trailing slash. The Dashboard Image prints it. While it is empty, no Dashboard Image is made.
- `DATABASE_PATH` is for development only. `compose.yaml` ignores it.

`.env` holds the key and the tokens, so it stays mode 600. Check with `stat -c '%a %U' .env`, which must print `600 root`.

Never paste the output of `docker compose config`: it prints the values from `.env`. To check the files, run `docker compose config --quiet`, which prints nothing when they are valid.

### 1.4 Write the image tag

`compose.yaml` names two images, both with the tag `IMAGE_TAG` in `.env`:

- The app image, `ghcr.io/rawinan-soma/heat-health-dashboard`. `web`, `fetch` and `backup` run it.
- The job image, `ghcr.io/rawinan-soma/heat-health-dashboard/dashboard-image`. It holds Chromium, which only this job needs, so the app image stays without it.

In `.env`, set `IMAGE_TAG` to a published tag: `sha-` and the first 7 characters of a commit on `main` whose CI run passed, such as `IMAGE_TAG=sha-1a2b3c4`. CI publishes both images with that tag. While `IMAGE_TAG` is empty, `compose.yaml` names `sha-0000000`, which matches no image, and `docker compose pull` fails.

CI publishes images only for a push to `main`, so the work must reach `main` before its first deploy. GHCR makes a new package private. After the first publish, the repository owner opens each of the two packages on GitHub, `heat-health-dashboard` and `heat-health-dashboard/dashboard-image`, then Package settings, Change visibility, Public. Until then `docker compose pull` fails without a login.

### 1.5 Create the tunnel

The dashboard gets its own tunnel, separate from as-dashboard's, on a subdomain of the same domain. In Cloudflare Zero Trust, create a tunnel of type cloudflared and copy its token into `CLOUDFLARE_TUNNEL_TOKEN`. Add a public hostname to it: `heat.example.org`, service type HTTP, URL `web:3000`. The tunnel then sends traffic to `http://web:3000`, the web service's name on the Compose network. No port is opened on the router or on the LXC: `compose.yaml` publishes none.

### 1.6 Start the dashboard

**LXC.**

```sh
docker compose pull
docker compose up -d
docker compose ps -a
```

`ps -a` must show `web` healthy and `cloudflared` healthy. `fetch`, `backup` and `dashboard-image` are not listed: they run only on demand. `docker compose pull` pulls the job image too, so the first Dashboard Image does not wait for a download. Then check:

- `https://heat.example.org/` shows the page. Before the first fetch it shows the no-data banner, which is right.
- `https://heat.example.org/health` answers 503 with `"problems":["no-forecast","missing-provinces"]` until the first fetch.

### 1.7 Install the timers and the units

**LXC.** Install the two timers, the fetch at 06:00 and 18:00 Asia/Bangkok and the backup at 02:00 Asia/Bangkok, and the Dashboard Image unit, which the end of each fetch job starts.

```sh
cp ops/systemd/heat-health-*.service ops/systemd/heat-health-*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now heat-health-fetch.timer heat-health-backup.timer
systemctl list-timers 'heat-health-*'
systemctl show -p OnSuccess -p OnFailure heat-health-fetch.service
```

`list-timers` must show the next fetch at 06:00 or 18:00 and the next backup at 02:00, in Thai time. `systemd-analyze calendar '*-*-* 06,18:00:00 Asia/Bangkok'` prints the next fetch times too. `systemctl show` must print `OnSuccess=heat-health-dashboard-image.service` and `OnFailure=heat-health-dashboard-image.service`. Do not enable `heat-health-dashboard-image.service`: it has no timer and no `[Install]` section, and the fetch unit starts it.

### 1.8 Run the smoke fetch and the first fetch

**LXC.** The smoke fetch asks WeatherAPI for one Point, forecast and yesterday's history, with the key in `.env`. It writes nothing:

```sh
docker compose run --rm --no-deps fetch node src/lib/server/fetch/smoke.ts
```

It prints one line for the forecast, one for the history and `smoke: ok`, and exits 0. Any other answer (`smoke: FAILED` with an HTTP error, or `WEATHERAPI_KEY is not set`) means the key or the plan is wrong. Fix it before you go on.

The first real fetch comes from the timer at the next 06:00 or 18:00. A fetch started by hand outside the hour after a slot makes no attempt (see [section 3](#3-the-fetch-job)), so wait for the timer. Then check that `/health` answers 200, and that the Dashboard Image followed the fetch, as [The Dashboard Image after each fetch job](#the-dashboard-image-after-each-fetch-job) says.

#### The TMD smoke test

**LXC.** With `TMD_NWP_TOKEN` in `.env`, this asks the real TMD for the hours it has and for one Point's forecast. It writes nothing and does not change where the page's data comes from:

```sh
docker compose run --rm --no-deps fetch node src/lib/server/fetch/smoke-tmd.ts
```

On a developer machine, `pnpm smoke:tmd` with `TMD_NWP_TOKEN` in the shell does the same; never run it in CI. It sends three requests at most. TMD allows 60 a minute for the whole account. It prints:

- the first and last hour TMD has;
- how many hours each request got. Today can have fewer than 24, because TMD's forecast starts part-way through the day;
- for each day, the hour with the highest Heat Index, with its temperature and humidity;
- `smoke: ok`, and it exits 0.

Otherwise it exits 1 and says why, and never prints the token:

| The output                                                         | What to do                                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `TMD_NWP_TOKEN is not set`                                         | Put the token in `.env`.                                                            |
| `HTTP 401: the token is wrong or expired`                          | Create a new token on the TMD site and replace the old one.                         |
| `HTTP 429: over the rate limit`                                    | Something else used the account's 60 requests. Wait a minute and run it again.      |
| `request timed out`, `request failed` or another HTTP status       | The network or TMD has a problem. Run it again later.                               |
| `malformed response`                                               | TMD changed its answer. The client (`src/lib/server/fetch/tmd.ts`) needs a change.  |
| `TMD has nothing for today or the next two days`, `TMD sent no hours` | TMD has not published a current forecast. Run it again later.                    |

#### Fetching TMD by hand

**LXC.** This fetches TMD's forecast for all 77 Points, from today to two days ahead, into tables of its own. No timer runs it yet, the page does not show its data, and it changes none of the WeatherAPI data:

```sh
docker compose run --rm --no-deps fetch node src/lib/server/fetch/fetch-tmd.ts
```

On a developer machine, `pnpm fetch:tmd` does the same with `TMD_NWP_TOKEN` and `DATABASE_PATH` in the shell. A healthy fetch takes about 2.5 minutes, because TMD allows 60 requests a minute. Do not run the TMD smoke test or a second copy with another database meanwhile: together they can pass that limit.

The job belongs to the slot of the current hour. It makes at most three attempts in it, each five minutes after the last one ended, and asks again only for the Points the slot lacks. It starts none after minute 48, so it always ends before the next hour. Each attempt starts with another Point, so when TMD is too slow for all 77, the ones left over change from hour to hour. Each attempt logs `fetch: run <id> attempt <n> <ok|partial|failed>, <points> of 77 points, <points> fetched`, and each failed Point logs one line with the reason. No line holds the token.

| The output                                                    | What to do                                                                                    |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `HTTP 401: the token is wrong or expired`, exit code 1        | The job stops and keeps what it had. Replace the token, then run it again after five minutes. |
| `no attempt for the slot ...: it has every point`             | Nothing to do until the next hour.                                                            |
| `no attempt for the slot ...: attempt <n> has just finished`  | Run it again at the time the line gives, in UTC.                                              |
| `no attempt for the slot ...: attempt <n>, ... has not finished` | Another job is fetching. If it was killed, the slot is free 12 minutes after its start.    |
| `no attempt for the slot ...: it had 3 attempts`, or `too late for an attempt to end before the next slot` | Run it in the next hour.                                        |

### 1.9 Schedule the nightly snapshot

**host.** In Datacenter, Backup, add a job for LXC `220`: at 03:00, mode Snapshot, storage `backup-store`, retention keep-last 7. The 03:00 snapshot then holds the 02:00 backup in the `backups` volume. Check that the host's time zone is Asia/Bangkok too (`timedatectl`), or shift the time.

### 1.10 Set up the uptime monitor

In UptimeRobot (free plan), add a monitor:

- Type HTTP(s), URL `https://heat.example.org/health`, interval 5 minutes.
- Alert contact: the operator's email. It is set in UptimeRobot only and never written into this repository.

`/health` answers 503 when the latest Forecast Set is more than 13 hours old, when there is none, or when more than 10 Provinces have no data, and 200 otherwise. A Province also has no data when its day lacks any hour from 10:00 to 18:00.

On a 503, read `problems` in the body, then the fetch job's log ([section 3](#3-the-fetch-job)):

- **`no-forecast` or `stale`.** The fetch job has not delivered. The log says why.
- **`missing-provinces` alone, and the slot's last `fetch: run` line says `partial` or `failed`.** Requests failed. The `fetch: point` lines give the reasons. Within the hour after the slot you can [run a fetch by hand](#running-a-fetch-by-hand); after it, the next slot fills the page.
- **`missing-provinces` alone, and that line says `ok`.** Every request succeeded, but WeatherAPI sent days that lack hours, and the log does not name them. A fetch by hand does not help, because it does not ask again for a Point the slot already has. Wait for the next slot. If that one is short too, run the smoke fetch ([section 1.8](#18-run-the-smoke-fetch-and-the-first-fetch)): it prints how many hours WeatherAPI sends for one Point, 72 for a full forecast of 3 days.

## 2. Before the first release

Run [the release checklist](#6-release-checklist) and [a restore test](#5-restore-a-backup), and record both.

## 3. The fetch job

`heat-health-fetch.timer` starts `heat-health-fetch.service` at 06:00 and 18:00 Asia/Bangkok. The service runs `docker compose run --rm -T fetch`: one fetch job in a new container from the image in `compose.yaml`, which exits when the job ends. Its output goes to the journal:

```sh
journalctl -u heat-health-fetch.service --since today
systemctl status heat-health-fetch.service
```

A job works out its Scheduled Slot, the latest 06:00 or 18:00, and makes attempts for it:

- Each attempt asks WeatherAPI for every Point the slot's Forecast Set still lacks, and logs one line when it ends: `fetch: run <id> attempt <n> <ok|partial|failed>, <points> points, history of <points> points`. Lines starting `fetch: point` or `fetch: history point` name a Point that failed and why. No line holds the key or a request URL.
- While the set is incomplete, the job waits 15 minutes and tries again, up to four attempts in all, all starting within the hour after the slot. A job can therefore run for up to about an hour. systemd does not start a second timer job while one runs.
- An attempt stops asking after 10 minutes, and a WeatherAPI request that has not answered in 30 seconds counts as failed (ADR 0002).
- The job exits 0 when the set ends ok or partial. It exits 1 only when it ran the slot's last attempt and that attempt failed; `systemctl status` then shows the unit failed.

### Running a fetch by hand

**LXC.** You can start a fetch while the timer's job runs, or at any other time:

```sh
docker compose run --rm fetch
```

Both jobs share one rule, kept in the database, so they never make a fifth attempt or ask WeatherAPI for the same Points at once (ADR 0002). A manual run either makes the slot's next attempt or is turned away. Turned away, it calls nothing, logs exactly one line and exits 0, even when the slot's set is incomplete. The line is one of these three, with the slot and the time in UTC (06:00 Asia/Bangkok is `23:00:00.000Z` the day before, 18:00 is `11:00:00.000Z`):

| When                                              | The line                                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Another attempt of the slot is running            | `fetch: no attempt for the slot <slot> at <now>: attempt <n>, started at <time>, has not finished`                 |
| The slot already had four attempts                | `fetch: no attempt left for the slot <slot> at <now>: it had 4 attempts`                                         |
| It is more than an hour after the slot            | `fetch: no attempt left for the slot <slot> at <now>: outside the hour after the slot`                           |

For example, the timer starts the 18:00 job and its first attempt at 18:00:01. A manual run at 18:10, while that attempt still runs, prints `fetch: no attempt for the slot 2026-12-13T11:00:00.000Z at 2026-12-13T11:10:00.000Z: attempt 1, started at 2026-12-13T11:00:01.000Z, has not finished` and exits 0.

What this means in practice:

- A manual run is useful only within the hour after 06:00 or 18:00, for example to fill a partial set after WeatherAPI recovers. Outside that hour it does nothing; the next slot fills the page.
- A manual attempt counts toward the slot's four. If the timer's job is waiting between attempts and a manual run makes one, the timer's job finds fewer attempts left, or a complete set, and ends early.
- An attempt holds the slot for at most 15 minutes from its start. If a job is killed mid-attempt, its attempt stays without a status. The slot is free again 15 minutes after that attempt started, and the killed attempt still counts toward the four.
- The timer's job runs in a container named `heat-health-fetch-timer`. systemd stops it after 90 minutes, which a healthy job never reaches (it ends by about 72 minutes after the slot). On that timeout, or on `systemctl stop heat-health-fetch.service`, systemd kills the `docker compose` client, which alone would leave the container running; the unit's `ExecStopPost` then removes the container with `docker rm -f`. A manual run's container is not touched. To stop a manual run, press Ctrl-C and check `docker compose ps -a`; remove a `fetch` container it still lists as running with `docker rm -f <name>`.
- A manual fetch does not start the Dashboard Image job; only the fetch unit does. When a manual run that made an attempt ends, make the image by hand with `systemctl start heat-health-dashboard-image.service` ([Making the image by hand](#making-the-image-by-hand)), then check it as [The Dashboard Image after each fetch job](#the-dashboard-image-after-each-fetch-job) says. Without that step the button shows `ภาพยังไม่พร้อม` until the fetch job of the next slot ends.

### Filling the past days of the trend

A fetch job asks only for yesterday's history, so after a first install the trend gains one day per day. A day on which every fetch failed stays empty too. The backfill asks WeatherAPI for each of the five days before today, for every Point whose day is not complete in the database.

**LXC.** Run it more than an hour after a slot, so that it does not share the 10 requests a second with the fetch job:

```sh
docker compose run --rm fetch node src/lib/server/fetch/backfill-history.ts
systemctl start heat-health-dashboard-image.service
```

- It logs `backfill: <date>: 77 of 77 points complete` for each day, newest first, and exits 0. It exits 1 when a Point of any day is still incomplete.
- It sends at most 385 requests (five days of 77 Points), plus repeats after HTTP 429. Each Point is saved as it arrives, so run it again after a failure: it asks only for what is missing.
- The page shows the new days on its next load. Nothing needs a restart. The second command makes the Dashboard Image again with them.
- The WeatherAPI plan decides how far back it can go. The docs say that the Free plan gives only yesterday, so run the backfill while the account still has its trial. On 2026-12-15 the project's key still answered for all five days.

### The Dashboard Image after each fetch job

When `heat-health-fetch.service` ends, whether it succeeded or failed, systemd starts `heat-health-dashboard-image.service` once (ADR 0005). It must follow every fetch job: only a run of the job removes an image whose Forecast Set has expired, which the WeatherAPI terms require within 24 hours. It runs `docker compose run --rm -T dashboard-image` in a container named `heat-health-dashboard-image-unit`, after a fetch or a start by hand alike. The job opens the page at `http://heat-health-web:3000/dashboard-image` over the Compose network, not through the tunnel, and photographs it. It writes the JPG into the `images` volume, which `web` reads only. The header button `บันทึกเป็นภาพ (ข้อมูล HH:MM น.)` then downloads it. The job takes well under a minute; systemd stops it after 5 minutes.

Check that the image followed a fetch, for example after the first fetch and after each deploy:

```sh
journalctl -u heat-health-fetch.service -u heat-health-dashboard-image.service --since today
systemctl status heat-health-dashboard-image.service
docker compose run --rm dashboard-image ls -l /images
```

- After the fetch's last `fetch: run` line, the image unit logs `dashboard-image: heat-health-<date>-<HHMM>.jpg of Fetch Run <id>`, with the run id of that line. `ls` shows that JPG and `dashboard-image.json`. The page then shows the button with the slot's time, and the button downloads that file.
- `dashboard-image: the page shows no Forecast Set, so no image` means the page has no current data, as after a failed first fetch. The job exits 0 and the button offers no image.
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

A fetch job that ends while this runs starts the unit, and the two runs overlap. So do not run it between 06:00 and 07:30 or 18:00 and 19:30, while a fetch job may end.

## 4. Deploy and upgrade

To run a new version:

1. Look at what changed between the running commit and the new one. If the new commit changes `compose.yaml`, `.env.example`, `ops/` or this runbook, copy those files again. Keep your `.env`, and add any new setting of `.env.example` to it. If `ops/systemd/` changed, copy the units again and run `systemctl daemon-reload`.
2. **LXC.** Take a backup by hand: `ops/backup.sh`. Note the file it names on its last line.
3. In `.env`, set `IMAGE_TAG` to the new `sha-` tag ([1.4](#14-write-the-image-tag)).
4. **LXC.** Pull and start:

   ```sh
   docker compose pull
   docker compose up -d
   docker compose ps -a
   ```

   `web` applies any new migration when it starts, and so does the next fetch. Check that `web` and `cloudflared` are healthy and the page loads. The next timer job and the Dashboard Image job after it use the new images; nothing else needs restarting. To see the new version's image at once, run `systemctl start heat-health-dashboard-image.service`.

Migrations only add, so an older image still runs on a database that a newer one migrated. To go back to the old version, set the old tag back in `IMAGE_TAG` in `.env` and run `docker compose up -d`. If the data itself is wrong, [restore](#5-restore-a-backup) the backup from step 2.

Avoid deploying between 06:00 and 07:00 or 18:00 and 19:00, while the timer's job may run. Deploying then is safe, since `docker compose up -d` does not touch a running fetch container, but that attempt finishes on the old image.

## 5. Restore a backup

`ops/backup.sh` runs every night at 02:00 from `heat-health-backup.timer`. It copies the live database with `sqlite3 .backup` while `web` reads and a fetch may write, checks the copy with `PRAGMA integrity_check`, and keeps it in the `backups` volume as `heat-health-<UTC time>.db`. It keeps the newest 7. Its log:

```sh
journalctl -u heat-health-backup.service --since -7d
docker compose run --rm --no-deps backup ls -l /backups
```

Each run logs a `start` line, the copy's size with its Fetch Run count, a `done` line and `backup: <file name>`. A failed run has no `done` line, and `systemctl status heat-health-backup.service` shows the unit failed.

To restore a backup into the running LXC, for example after a bad deploy or a damaged database, stop the timers first. A fetch that starts after `docker volume rm` (from the timer, the timer's catch-up after a reboot, or by hand) would create a new empty database in the volume, and `ops/restore.sh` would then refuse; a fetch still running would make `docker volume rm` fail.

```sh
systemctl stop heat-health-fetch.timer heat-health-backup.timer
docker compose ps -a                         # no fetch or backup running; wait for one to end
docker compose stop web
docker compose rm -f web
docker volume rm heat-health-dashboard_data   # deletes the live database; the backup is the copy
ops/restore.sh heat-health-<UTC time>.db
docker compose up -d
systemctl start heat-health-fetch.timer heat-health-backup.timer
```

`ops/restore.sh` takes the file name as `backup ls` shows it. It checks the copy with `PRAGMA integrity_check`, and prints `restored: <n> fetch runs, <n> history hours`. It refuses with exit code 3 while `web` runs, while a fetch runs (the timer's or a manual one), or while the `data` volume holds a database. If it refuses because the volume holds a database you did not expect, a fetch ran after `docker volume rm`: run `docker volume rm` again and repeat the restore.

### Restore test

The restore test proves that a nightly snapshot, and the backup inside it, bring the dashboard back. Run it before the first release and again after each major change. It uses a temporary LXC with a new ID, `292`, restored from the newest snapshot of `220`.

The restored LXC is a copy of production, with the production tunnel token, WeatherAPI key and TMD token, and its timers enabled. Start it with its network down, and turn those off before the network comes up.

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
   systemctl disable --now heat-health-fetch.timer heat-health-backup.timer
   cd /opt/heat-health-dashboard
   docker compose down
   ```

   In `.env`, empty `WEATHERAPI_KEY`, `TMD_NWP_TOKEN` and `CLOUDFLARE_TUNNEL_TOKEN`.

3. **LXC 292.** Restore the newest nightly backup into an empty `data` volume, as above:

   ```sh
   docker compose run --rm --no-deps backup ls -l /backups
   docker volume rm heat-health-dashboard_data
   ops/restore.sh <newest backup>
   docker compose up -d web
   docker compose exec web node -e "fetch('http://127.0.0.1:3000/health').then(async (r) => console.log(r.status, await r.text()))"
   ```

   `/health` answers with `fetchedAt` the time of the last fetch before 02:00. It answers 503 with `stale` when that is more than 13 hours before now, which is expected in a test; the body proves the data is back. Compare the Fetch Run count that `restore.sh` printed with production: **LXC 220** `docker compose run --rm --no-deps backup sqlite3 -readonly /data/heat-health.db 'SELECT count(*) FROM fetch_run'`. Runs after 02:00 are not in the backup.

4. **host.** Remove the temporary LXC: `pct stop 292 && pct destroy 292 --purge`.
5. Record the date, the snapshot and the result in [Records](#records).

The developer's machine runs the same backup and restore, with made-up data, through `control.ts backup` in the verify skill.

## 6. Release checklist

Before each GitHub Release, do these and write the results in the release notes:

1. **Smoke fetch.** **LXC.** `docker compose run --rm --no-deps fetch node src/lib/server/fetch/smoke.ts` ends with `smoke: ok`. On a developer machine, `pnpm smoke:fetch` with `WEATHERAPI_KEY` in the shell does the same; never run it in CI. Record the two counts it printed, never the key.
2. **Lighthouse.** In Chrome DevTools, Lighthouse, mode Navigation, device Mobile, on `https://heat.example.org/`. Record the Performance, Accessibility, Best practices and SEO scores.
3. **Accessibility by hand.**
   - Keyboard only: Tab reaches every Province name in the dangerous-Province lists, Enter or Space pins its tooltip on the map, Escape closes it, and the focus is always visible.
   - Screen reader (NVDA on Windows, or VoiceOver on iPhone): the heading, the data time, the two national cards, the forecast, the dangerous-Province lists, every Province's level in the table, the advice and "กรณีฉุกเฉิน โทร 1669" are read. The map itself is skipped.
   - Zoom to 200% and a 360 px wide screen: nothing is cut off and the page does not scroll sideways.

   Record who checked, with which browser and reader, and what failed.
4. **Health.** `https://heat.example.org/health` answers 200 after the latest slot.

## 7. Weekly check

Once a week. UptimeRobot alerts only on `/health`, so this check is how a failed backup or a full disk is found.

1. **Timers. LXC.** `systemctl list-timers 'heat-health-*'`: both have a next and a last run. `systemctl --failed`: no `heat-health-*` unit.
2. **Fetch log. LXC.** `journalctl -u heat-health-fetch.service --since -7d | grep 'fetch: run'`: two slots a day, most of them `ok`. `journalctl -u heat-health-dashboard-image.service --since -7d | grep 'dashboard-image:'`: one image after each fetch job.
3. **Backups. LXC.** `docker compose run --rm --no-deps backup ls -l /backups`: 7 copies, the newest from this morning, sizes not smaller than before without a reason.
4. **Snapshots. host.** `pvesm list backup-store --vmid 220`: 7 snapshots, the newest from this morning.
5. **Disk.** **LXC** `df -h /` and `docker system df`. **host** `pvesm status` for `backup-store`. Act before either passes 80% used. The database grows only by `history_hour`; review it when the file passes 1 GB (`docker compose run --rm --no-deps backup ls -l /data`).
6. **Health. LXC.** `docker compose ps -a`: `web` and `cloudflared` healthy.

## Records

### Restore tests

| Date | Snapshot | Result | By |
| ---- | -------- | ------ | -- |

### Releases

The release checklist results go in each GitHub Release's notes.
