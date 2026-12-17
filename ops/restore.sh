#!/usr/bin/env bash
# Usage: ops/restore.sh [--check] <backup file name>
# Restores a copy that ops/backup.sh wrote, named as it is in the `backups` volume (for example
# heat-health-20261214T190000Z.db), into this folder's Compose project. The `data` volume must hold
# no database: stop the timers and remove the volume first (docs/runbook.md, Restore). It refuses,
# with exit code 3, while web or a fetch runs, and when the volume already holds a database, so it
# cannot overwrite live data or race a fetch that would create one. It also refuses a copy made
# before the switch to TMD: it holds nothing this version can show, and web would delete what it
# holds. The old version's own ops/restore.sh restores it (docs/runbook.md, section 8.3).
# It checks the copy with `PRAGMA integrity_check` before it writes anything, then stops there;
# start web with `docker compose up -d`. web finds every migration of the copy already applied and
# applies any newer one.
# With --check it only says whether it accepts the copy, and changes nothing. That works while web
# runs and whatever state the live database is in, so run it before you remove the `data` volume.
set -euo pipefail
mode=restore
if [ "${1:-}" = --check ]; then
	mode=check
	shift
fi
name=${1:?usage: ops/restore.sh [--check] <backup file name>}
[[ $name =~ ^heat-health-[0-9]{8}T[0-9]{6}Z\.db$ ]] || { echo "not a backup file name: $name" >&2; exit 2; }
cd "$(dirname "$(readlink -f "$0")")/.."
# `ps -a` and not `ps <service>`: only -a lists the one-off containers of `docker compose run fetch`
# in every case.
running=
[ $mode = check ] || running=$(docker compose ps -a --format '{{.Service}} {{.State}}' | awk '$2 == "running" { print $1 }')
if grep -qx web <<<"$running"; then
	echo "refused: web is running; stop it with docker compose stop web" >&2
	exit 3
fi
if grep -qx fetch <<<"$running"; then
	echo "refused: a fetch is running; stop heat-health-fetch.timer and wait for the fetch to end" >&2
	exit 3
fi
# Without /dev/null, docker would swallow the commands pasted after this script in the operator's
# terminal, and web and the timers would stay stopped.
docker compose run --rm --no-deps -T backup sh -eu -c '
	from=/backups/$1 to=$DATABASE_PATH
	[ -f "$from" ] || { echo "no such backup: $from" >&2; ls -1 /backups >&2; exit 2; }
	if [ "$2" = restore ] && { [ -e "$to" ] || [ -e "$to-wal" ]; }; then
		echo "refused: $to already exists; restore only into an empty data volume" >&2
		exit 3
	fi
	check=$(sqlite3 -readonly "$from" "PRAGMA integrity_check")
	[ "$check" = ok ] || { echo "integrity_check of $from: $check" >&2; exit 1; }
	if [ "$(sqlite3 -readonly "$from" "SELECT count(*) FROM sqlite_master WHERE name = '\''hourly_fetch_run'\''")" = 0 ]; then
		echo "refused: $1 is from before the switch to TMD, and this version would delete all it holds; to go back to the old version, see docs/runbook.md, section 8.3" >&2
		exit 3
	fi
	if [ "$2" = check ]; then
		echo "check ok: $1"
		exit 0
	fi
	cp "$from" "$to.partial"
	mv "$to.partial" "$to"
	sqlite3 -readonly "$to" "SELECT '\''restored: '\'' || (SELECT count(*) FROM hourly_fetch_run) || '\'' fetch runs, '\'' || (SELECT count(*) FROM point_hour) || '\'' point hours'\''"
' sh "$name" "$mode" </dev/null
[ $mode = check ] || echo "now start web: docker compose up -d"
