# The server pulls the version that the `production` tag names

A deploy was a person on the LXC over SSH, from the one laptop that can reach it. The owner wants to order a deploy from anywhere, with GitHub still unable to run a command on the server.

A person starts the workflow `deploy.yml` with a `sha-` tag. It checks that both images of that version exist and come from a commit on `main`, then points the `production` tag of the app image at it. On the server, `heat-health-deploy.timer` starts `ops/deploy.sh` every 5 minutes. The script reads from the tagged image one thing, the commit it was built from. When that is not the version in `.env`, it checks the disk, pulls, backs up, switches and checks `web` and `/health`, and goes back when the check fails. A merge alone changes nothing on the site.

`ops/` and `compose.yaml` still reach the server only by hand, so a change in the repository cannot change what the server does. `deploy.yml` therefore refuses a version whose `compose.yaml`, `.env.example` or `ops/` differ from those of the version ordered before, until the person says that the files are copied.

## Considered options

- **A self-hosted Actions runner on the LXC.** GitHub warns against one for a public repository, because a pull request from a fork can run code on it.
- **SSH from GitHub Actions.** It needs an open port or a tunnel, and a key to the server kept in GitHub.
- **Watchtower.** It has no backup before an update, and its way back is not ours to define.
- **Follow the newest image on `main`.** Every merge would then be a deploy.
- **A `production` tag on both images.** The two tags move one after the other, so the server could read a mixed pair. With the tag on the app image alone, one move orders both.
- **Fail on any 503 of `/health`.** It answers 503 for old or missing TMD data too, and a deploy during a TMD outage would always be undone. So a 503 fails the check only when the version before did not answer 503.

## Consequences

- Whoever can write to the repository can choose which published version runs. They cannot run anything else on the server.
- The server reports to nobody. The site's `/_app/version.json`, which SvelteKit writes at each build, shows from outside which version runs, and the workflow prints the value to expect.
- A version that failed its check is refused until another one is ordered, or the site would go down every 5 minutes. To try it again, order the running version first.
- Going back does not restore the database. Migrations only add, so the earlier version runs on it.
- Each deploy makes a backup, so `ops/backup.sh` now deletes copies by age, 30 days, and not all but the newest 7. Otherwise 7 deploys would push out every nightly copy.
- The images of the last 3 versions stay on the server, about 1 GB each, and a deploy needs 3 GB free.
