# The fetch and the backup run as one-shot Compose services, started by systemd timers

The deploy follows as-dashboard (#23): Docker Compose in a Proxmox LXC, the image from GHCR, a Cloudflare Tunnel and a nightly backup in a volume that vzdump snapshots. Two jobs run on a schedule here: the fetch every hour on the hour and the SQLite backup at 02:00, both Asia/Bangkok. The fetch ran at 06:00 and 18:00 until the move to TMD (#67, ADR 0006). Both are services of `compose.yaml` in the `jobs` profile, so `docker compose up` never starts them, and both run from the app image with `docker compose run --rm`. systemd timers in `ops/systemd/` start them, with `Asia/Bangkok` in `OnCalendar`, so the schedule does not depend on the LXC's time zone. The backup is the sqlite3 shell's `.backup`, so the image now installs the `sqlite3` package.

## Considered options

- **cron, as as-dashboard.** cron runs in the LXC's time zone and cannot name another, so the acceptance check "the timer is in Asia/Bangkok" would rest on the LXC's setting. A oneshot unit also keeps a second timer job from starting while one runs, and its log and failure state are in the journal and `systemctl --failed`.
- **sqlite3 on the LXC, outside Docker.** It would have to open the database file inside Docker's volume folder as the container's user, and its version would drift from the app's. In the image, the backup and restore use the same files, the same user and a version pinned by the image.
- **better-sqlite3's backup() in a Node script.** It needs no new package, but the spec names `sqlite3 .backup`, and the sqlite3 shell also gives the operator `integrity_check` and ad-hoc queries in the restore steps.
- **A `flock` around the fetch, as ADR 0002 considered.** Not added: the lease in the database already keeps a timer job and a manual run from overlapping, on any host.

## Consequences

- A fetch must end before the next one starts. The job ends by minute 58:35 (ADR 0002), and the unit's time limits end it before the next slot even when Docker hangs for a while (`heat-health-fetch.service`).
- The image carries the sqlite3 package.
- A deploy changes the image for the timer's next job with no restart, because each job starts a new container.
- A backup copy is written in rollback-journal mode, so each copy is one file; web turns WAL on again when it opens a restored copy.
