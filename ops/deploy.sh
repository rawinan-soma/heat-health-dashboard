#!/usr/bin/env bash
# Runs the version that the `production` tag on GHCR names. heat-health-deploy.timer starts it every
# 5 minutes through heat-health-deploy.service (docs/runbook.md, section 4; ADR 0009). Run it by hand
# only as `systemctl start heat-health-deploy.service`: systemd never runs two at once.
# From GitHub it takes one thing, the commit the tagged image was built from. Every command it runs
# is in this file, which reaches the server only when the operator copies it.
# IMAGE_TAG in .env is the version the server runs. When the order names another one, it checks the
# free disk space, pulls both images, runs ops/backup.sh, sets IMAGE_TAG and starts web. If web does
# not become healthy, or /health gets worse, it goes back to the version before and refuses that
# order until another version is ordered. Nothing before the change of IMAGE_TAG touches the site,
# so an error there leaves it as it is, and the next run tries again.
# It exits 0 when the server runs the ordered version and 1 otherwise, so `systemctl --failed` lists
# the unit for as long as the two differ.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."

app=ghcr.io/rawinan-soma/heat-health-dashboard
job=$app/dashboard-image
min_free_gb=3 # one version unpacks to about 1 GB
keep_versions=3

# The state between runs, one small file each:
#   previous  the version to go back to; it exists only while a new one is not yet proven
#   refused   the version that failed its check
#   history   the versions that passed it, newest first; their images stay
state=${STATE_DIRECTORY:-/var/lib/heat-health-deploy}
mkdir -p "$state"

fail() {
	echo "deploy: ERROR: $*" >&2
	exit 1
}

# 200, 503 or another status of /health, or `none` when web does not answer.
health() {
	docker compose exec -T web node -e \
		"fetch('http://127.0.0.1:3000/health', { signal: AbortSignal.timeout(10000) }).then((r) => console.log(r.status), () => process.exit(1))" \
		</dev/null 2>/dev/null || echo none
}

start_web() {
	sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$1/" .env &&
		docker compose up -d --wait --wait-timeout 180 web </dev/null
}

# /health answers 503 for old or missing TMD data too, which is no fault of the new version. So a 503
# fails the check only when the version before did not answer 503 itself.
works() {
	local after
	start_web "$1" || return 1
	after=$(health)
	echo "deploy: /health of $1: $after, before: $2"
	[ "$after" = 200 ] || { [ "$after" = 503 ] && [ "$2" != 200 ]; }
}

go_back() {
	local previous
	previous=$(cat "$state/previous")
	start_web "$previous" || fail "$previous does not start either; the site may be down"
	rm "$state/previous"
	echo "deploy: back on $previous"
}

# Puts the versions given, newest first, at the head of the history and removes every other image.
remove_old_images() {
	{ printf '%s\n' "$@"; cat "$state/history" 2>/dev/null || true; } |
		awk -v keep="$keep_versions" '!seen[$0]++ && ++n <= keep' >"$state/history.new"
	mv "$state/history.new" "$state/history"
	docker image ls --format '{{.Repository}}:{{.Tag}}' | while IFS=: read -r name tag; do
		[[ $name == "$app" || $name == "$job" ]] && [[ $tag == sha-* ]] || continue
		grep -qx "$tag" "$state/history" && continue
		# A fetch that still runs on an old image keeps it until the next deploy.
		docker image rm "$name:$tag" >/dev/null || echo "deploy: $name:$tag stays for now"
	done
}

if [ -s "$state/previous" ]; then
	echo "deploy: the last deploy was interrupted"
	go_back
fi

running=$(sed -n 's/^IMAGE_TAG=//p' .env)
[[ $running =~ ^sha-[0-9a-f]{7}$ ]] || fail "IMAGE_TAG in .env is not one sha- tag"

commit=$(timeout 60 docker buildx imagetools inspect "$app:production" \
	--format '{{index .Image.Config.Labels "org.opencontainers.image.revision"}}') ||
	fail "could not read $app:production"
[[ $commit =~ ^[0-9a-f]{40}$ ]] || fail "$app:production names no commit"
ordered=sha-${commit:0:7}

if [ "$ordered" = "$running" ]; then
	rm -f "$state/refused"
	exit 0
fi
if [ "$ordered" = "$(cat "$state/refused" 2>/dev/null)" ]; then
	fail "$ordered failed its check before; still on $running until another version is ordered"
fi

echo "deploy: $running -> $ordered"
free_gb=$(df --output=avail -BG / | tail -n 1 | tr -dc 0-9)
[ "$free_gb" -ge "$min_free_gb" ] || fail "$free_gb GB free on /, $min_free_gb GB needed; still on $running"
IMAGE_TAG=$ordered timeout 20m docker compose --profile jobs pull -q web dashboard-image </dev/null ||
	fail "could not pull $ordered; still on $running"
ops/backup.sh || fail "the backup failed; still on $running"

before=$(health)
echo "$running" >"$state/previous"
if ! works "$ordered" "$before"; then
	docker compose logs --no-color --tail 30 web >&2 || true
	echo "$ordered" >"$state/refused"
	go_back
	remove_old_images "$running"
	fail "$ordered failed its check; the database is as $ordered left it, and the backup above is from before"
fi
rm -f "$state/previous" "$state/refused"
echo "deploy: running $ordered"

# The site runs the new version whatever happens to the saved image.
systemctl start heat-health-dashboard-image.service ||
	echo "deploy: the Dashboard Image job failed; see journalctl -u heat-health-dashboard-image.service" >&2
remove_old_images "$ordered" "$running"
