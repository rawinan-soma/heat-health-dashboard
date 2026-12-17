# Deploy

The production Compose project (`compose.yaml`) runs `web` all the time and starts `fetch` and `backup` on demand from the app image, and `dashboard-image` on demand from its own image. systemd timers in `ops/systemd/` start the fetch every hour on the hour and the backup at 02:00, Asia/Bangkok; the end of each fetch job starts `dashboard-image`. `docs/runbook.md` is the operator's guide; ADR 0003 records the choices. This journey runs the same project on this machine: both images, the app's and the dashboard-image job's, are built from the checkout instead of pulled, the fake TMD stands in for the real one, and cloudflared stays down.

## Sub-features

- `compose-config` validates `compose.yaml` without printing `.env`.
- `compose-fetch` runs `docker compose run --rm fetch`, the hourly TMD job, against the fake TMD into the `data` volume, and `web` serves what it wrote.
- `compose-refusal` shows the one line and exit 0 of a manual run that the slot turns away.
- `compose-image` runs `docker compose run --rm dashboard-image` after a fetch, and `web` serves the image it wrote (see `features/dashboard-image.md`).
- `backup-restore` runs `ops/backup.sh` while the database is written, then `ops/restore.sh` into an emptied volume, and `web` serves the restored data.
- `timers` fire every hour on the hour (fetch) and at 02:00 (backup) Asia/Bangkok, and the fetch unit starts the dashboard-image unit when it ends.
- `no-secrets` keeps keys, tokens and emails out of the tracked files.

## How to get to it (user POV)

- The operator follows `docs/runbook.md` on the LXC. Visitors see the page through the tunnel; the uptime monitor requests `/health`.

## Driving it with control.ts

Preconditions:

- Docker Engine with the Compose plugin, and the Docker bridge network (`docker network inspect bridge`). The fake listens on the bridge's gateway, which `host.docker.internal` names in the fetch container (`compose.verify.yaml`).
- Every Compose call gets an environment built from nothing and the run's own `compose.env`, which holds only made-up values. A `.env` in the repository root, or a `TMD_NWP_TOKEN` in your shell, never reaches a container.

- **Config.** `docker compose config --quiet` exits 0 and prints nothing. `docker compose --profile jobs config --services` lists `backup`, `web`, `cloudflared`, `dashboard-image` and `fetch`. Never run `docker compose config` without `--quiet` on a machine with a real `.env`: it prints the values.
- **Fetch into the volume.** Run `C launch --target compose --run compose`. It builds `heat-health-dashboard:verify-compose`, starts the project `heat-health-verify-compose` with `up -d --wait web` (web healthy), then runs `docker compose run --rm -T fetch` with the `e2e` scenario. The launch JSON shows exit 0 and `partial, 76 of 77 points`. `C doctor --run compose` shows `web of Compose project heat-health-verify-compose is running`, `GET / 200`, `/health 200 ... "missingProvinces":1` and the `hourly_fetch_run` rows, read with sqlite3 inside the web container. `C drive page --run compose` and `C drive map --run compose` pass: the page `web` serves is what `fetch` wrote to the shared volume.
- **Refused manual run.** On the same run, `C fetch --run compose --scenario e2e --at 2026-12-13T11:10:00Z --unfinished-since 2026-12-13T11:00:01Z` records the timer's first attempt of the 18:00 slot as running since 18:00:01, then runs a manual fetch container at 18:10: exit 0, 0 requests, and the one line `fetch: no attempt for the slot 2026-12-13T11:00:00.000Z at 2026-12-13T11:10:00.000Z: attempt 1, started at 2026-12-13T11:00:01.000Z, has not finished`. `C fetch --run compose --scenario e2e --at 2026-12-13T11:50:00Z`: exit 0, 0 requests, `fetch: no attempt for the slot 2026-12-13T11:00:00.000Z at 2026-12-13T11:50:00.000Z: too late for an attempt to end before the next slot`. `docs/runbook.md` lists the same reasons. Use a run with no fetch in the 18:00 slot yet: the Compose journey of `dashboard-image.md` makes one, and then the line ends with `it had 3 attempts`. Pass `--scenario e2e`: `fetch` records the scenario it is given as the run's, refused or not, and the recipes check that scenario's pins.
- **Backup and restore.** `C backup --run compose`. A writer in the web container inserts into a `verify_write` table for 6 s; `ops/backup.sh` runs 1.5 s into it. Then `ops/restore.sh` runs five times: while web runs (refused, exit 3); with web stopped but a fetch container running, one whose fake API never answers, as a timer job mid-attempt (refused, exit 3, `a fetch is running`); over the existing database once that fetch is removed (refused, exit 3); from a copy that `ops/backup.sh` makes of a database as it was before the switch to TMD (the copy exits 0 with `no TMD data, from before the switch`; the restore is refused, exit 3, and leaves the volume empty); and into an emptied `data` volume (exit 0, `restored: <n> fetch runs, <n> point hours`). `ops/restore.sh --check` accepts the first copy while web runs (exit 0, `check ok: <file name>`) and refuses the one from before the switch (exit 3). Last, web starts again on the restored file. `ok` is true when all twenty `checks` hold, among them: the copy passes `integrity_check`, is in `delete` journal mode, holds every hourly Fetch Run and some but not all of the written rows, and web reads the same rows and turns WAL back on. `C drive map --run compose` passes again afterwards.
- **Timers.** `systemd-analyze calendar --iterations=2 '*-*-* *:00:00 Asia/Bangkok'` gives two whole hours in a row; `systemd-analyze calendar '*-*-* 02:00:00 Asia/Bangkok'` gives 19:00 UTC. Read the `OnCalendar=` lines in `ops/systemd/*.timer` to be sure they are the values checked. `systemd-analyze verify ops/systemd/heat-health-fetch.service ops/systemd/heat-health-dashboard-image.service` prints nothing and exits 0, and `grep -E '^On(Success|Failure)=' ops/systemd/heat-health-fetch.service` shows both lines naming `heat-health-dashboard-image.service`. Never install the units on this machine.
- **No secrets.** `git grep -nIiE '(api[_-]?key|token|secret|password)\s*[:=]\s*\S{8,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}|\b[0-9a-f]{32}\b|eyJ[A-Za-z0-9_-]{20,}' -- . ':!pnpm-lock.yaml'` finds only `${...}` interpolations, the made-up TMD tokens in `src/lib/server/**/*.test.ts` and in `fake-tmd.ts` and `fetch-tmd-entry.ts` in `src/lib/server/testing/`, the line in `src/lib/server/fetch/tmd.ts` that reads `env.TMD_NWP_TOKEN`, and two public document URLs with a 32-digit hash in `docs/research/`.
- **Proof.** `evidence/fetch-<n>.log`, `evidence/image-build.log`, `evidence/backup/result.json` with the `ops/*.sh` logs beside it, and the recipe folders.
- **Cleanup.** `C stop --run compose` runs `docker compose --profile jobs down --volumes --remove-orphans` on the run's project and removes its two images. `docker ps -a --filter label=com.docker.compose.project=heat-health-verify-compose` and `docker volume ls | grep heat-health-verify` then list nothing.

## Gotchas

- The smoke test (`pnpm smoke:tmd`, `src/lib/server/fetch/smoke-tmd.ts`) calls the real API with the real token. It is never part of this skill. `smoke-tmd.test.ts` runs it against the fake TMD. The same holds for the fetch (`pnpm fetch:tmd`, `fetch-tmd.ts`), which `fetch-tmd.test.ts` runs.
- `C launch --target compose` rebuilds both images unless `--no-build` is given, and `--no-build` needs the run's images to exist already. Each run has its own two images, project, network and volumes, named after the run id.
- `C backup` leaves a `verify_write` table in the run's database. It exists only in that disposable volume.
