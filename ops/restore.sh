#!/usr/bin/env bash
# Usage: ops/restore.sh <backup file name>
# Restores a copy that ops/backup.sh wrote, named as it is in the `backups` volume (for example
# heat-health-20261214T190000Z.db), into this folder's Compose project. The `data` volume must hold
# no database: stop the timers and remove the volume first (docs/runbook.md, Restore). It refuses,
# with exit code 3, while web or a fetch runs, and when the volume already holds a database, so it
# cannot overwrite live data or race a fetch that would create one.
# It checks the copy with `PRAGMA integrity_check` before it writes anything, then stops there;
# start web with `docker compose up -d`. web finds every migration of the copy already applied and
# applies any newer one.
set -euo pipefail
name=${1:?usage: ops/restore.sh <backup file name>}
[[ $name =~ ^heat-health-[0-9]{8}T[0-9]{6}Z\.db$ ]] || { echo "not a backup file name: $name" >&2; exit 2; }
cd "$(dirname "$(readlink -f "$0")")/.."
# `ps -a` and not `ps <service>`: only -a lists the one-off containers of `docker compose run fetch`
# in every case.
running=$(docker compose ps -a --format '{{.Service}} {{.State}}' | awk '$2 == "running" { print $1 }')
if grep -qx web <<<"$running"; then
	echo "refused: web is running; stop it with docker compose stop web" >&2
	exit 3
fi
if grep -qx fetch <<<"$running"; then
	echo "refused: a fetch is running; stop heat-health-fetch.timer and wait for the fetch to end" >&2
	exit 3
fi
docker compose run --rm --no-deps -T backup sh -eu -c '
	from=/backups/$1 to=$DATABASE_PATH
	[ -f "$from" ] || { echo "no such backup: $from" >&2; ls -1 /backups >&2; exit 2; }
	if [ -e "$to" ] || [ -e "$to-wal" ]; then
		echo "refused: $to already exists; restore only into an empty data volume" >&2
		exit 3
	fi
	check=$(sqlite3 -readonly "$from" "PRAGMA integrity_check")
	[ "$check" = ok ] || { echo "integrity_check of $from: $check" >&2; exit 1; }
	cp "$from" "$to.partial"
	mv "$to.partial" "$to"
	sqlite3 -readonly "$to" "SELECT '\''restored: '\'' || (SELECT count(*) FROM fetch_run) || '\'' fetch runs, '\'' || (SELECT count(*) FROM history_hour) || '\'' history hours'\''"
' sh "$name"
echo "now start web: docker compose up -d"
