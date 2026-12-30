#!/usr/bin/env bash
# The nightly SQLite backup. heat-health-backup.timer runs it at 02:00 Asia/Bangkok, before the
# 03:00 vzdump snapshot of the LXC (docs/runbook.md). Run it by hand before an upgrade.
# sqlite3's .backup runs in the `backup` service (the app image) and copies a consistent database
# while web reads and a fetch writes. The copy goes to the `backups` volume as
# /backups/heat-health-<UTC time>.db, one file in rollback-journal mode. It is written under a
# .partial name, checked with `PRAGMA integrity_check`, and renamed only then, so a file ending in
# .db is always a whole, sound copy. It then deletes the copies older than BACKUP_KEEP_DAYS days
# (default 30). ops/deploy.sh makes a copy before each deploy too, and an age limit, unlike a number
# of copies, keeps many deploys in one day from pushing out the nightly ones.
# WeatherAPI's terms allow its forecast to be kept for 24 hours, so the copy holds none of it: its two
# tables are emptied in the .partial file. The live database keeps them.
# It also copies a database from before the switch to TMD, which has no hourly_fetch_run table.
# On success the last line is `backup: <file name>`.
# Run it from anywhere: it uses the Compose project in the folder above this script.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
keep=${BACKUP_KEEP_DAYS:-30}
[[ $keep =~ ^[1-9][0-9]*$ ]] || { echo "BACKUP_KEEP_DAYS must be a whole number from 1, not '$keep'" >&2; exit 2; }
name=heat-health-$(date -u +%Y%m%dT%H%M%SZ).db
echo "$(date -Is) backup $name: start"
# Without /dev/null, docker would swallow the commands pasted after this script in the operator's
# terminal.
docker compose run --rm --no-deps -T backup sh -eu -c '
	file=/backups/$1 keep=$2
	trap "rm -f \"$file.partial\" \"$file.partial-journal\"" EXIT
	[ -f "$DATABASE_PATH" ] || { echo "no database at $DATABASE_PATH" >&2; exit 1; }
	sqlite3 "$DATABASE_PATH" ".timeout 30000" ".backup '\''$file.partial'\''"
	# One self-contained file: a copy in WAL mode would leave -wal and -shm files beside it.
	sqlite3 "$file.partial" "PRAGMA journal_mode = DELETE" >/dev/null
	# The Fetch Runs go with the values, or a restored database would take their slot as fetched.
	for table in weatherapi_point_day weatherapi_fetch_run; do
		if [ "$(sqlite3 -readonly "$file.partial" "SELECT count(*) FROM sqlite_master WHERE name = '\''$table'\''")" = 1 ]; then
			sqlite3 "$file.partial" "DELETE FROM $table"
		fi
	done
	# .backup copies free pages too, and DELETE leaves its rows in them. VACUUM drops those pages.
	sqlite3 "$file.partial" "VACUUM"
	check=$(sqlite3 -readonly "$file.partial" "PRAGMA integrity_check")
	[ "$check" = ok ] || { echo "integrity_check of the copy: $check" >&2; exit 1; }
	if [ "$(sqlite3 -readonly "$file.partial" "SELECT count(*) FROM sqlite_master WHERE name = '\''hourly_fetch_run'\''")" = 0 ]; then
		holds="no TMD data, from before the switch"
	else
		holds="$(sqlite3 -readonly "$file.partial" "SELECT count(*) FROM hourly_fetch_run") fetch runs"
	fi
	mv "$file.partial" "$file"
	find /backups -name "heat-health-*.db" -mmin +$((keep * 1440)) -delete
	echo "$(stat -c %s "$file") bytes, $holds; kept: $(ls /backups/heat-health-*.db | wc -l) backups"
' sh "$name" "$keep" </dev/null
echo "$(date -Is) backup $name: done"
echo "backup: $name"
