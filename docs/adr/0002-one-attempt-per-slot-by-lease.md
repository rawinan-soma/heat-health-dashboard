# One attempt per Scheduled Slot, held by a lease on the unfinished Fetch Run

The systemd timer's fetch job and a manual `docker compose run --rm fetch` can run the same Scheduled Slot at once. Each job checked the four-attempt cap against its own count, so together they could make a fifth attempt, and two attempts running at once asked WeatherAPI for the same Points (#34). The fetch job now checks and records each attempt in one write transaction: the slot refuses an attempt when it already has four, when the attempt would start outside the hour after the slot, or while another attempt holds the lease. An attempt holds the lease from its start until it records its status, for at most 15 minutes (`ATTEMPT_LEASE_MS`). The owner chose this lease in triage.

## Considered options

- **A process lock such as `flock`.** It stops a second process on the same host only, and the database rule would still rest on how the job is started. It may come with the deploy (#23) as an extra guard; the database rule holds without it.
- **A lease with no timeout.** A job killed mid-attempt leaves its Fetch Run without a status, and the slot would stay blocked for good.
- **A lease column or table.** The Fetch Run row already marks a running attempt (no status) and records when it started, so the lease needs no new schema and no migration.

## Consequences

- 15 minutes must stay longer than the longest real attempt. A healthy attempt takes about 25 s for 252 requests at 10 a second, plus at most 5 waits on 429 of at most a minute. Two bounds keep a slow one inside the lease, as the owner asked on PR #39. A WeatherAPI request that has not answered in 30 s (`REQUEST_TIMEOUT_MS`) fails like any other failed request. An attempt asks nothing more 10 minutes after it started (`ATTEMPT_DEADLINE_MS`) and leaves the rest to the next attempt. With the request under way and one 429 wait after it, an attempt ends within 11.5 minutes. `fetch_run.started_at` keeps whole seconds, so the lease can end up to 999 ms early, which the margin absorbs.
- A Fetch Run left without a status counts toward the four attempts. A job killed twice in one slot leaves the slot two attempts.
- A job turned away logs one line that says why and exits 0, even after a failed attempt of its own. Only a job that ran the slot's last attempt exits 1, when that attempt failed (`jobFailed`). Otherwise the timer's job would report a failure while a manual job's attempt can still complete the set. The owner chose this on PR #39.
