# One attempt per Scheduled Slot, held by a lease on the unfinished Fetch Run

The systemd timer's fetch job and a manual `docker compose run --rm fetch` can run the same Scheduled Slot at once. Each job checked the four-attempt cap against its own count, so together they could make a fifth attempt, and two attempts running at once asked WeatherAPI for the same Points (#34). The fetch job now checks and records each attempt in one write transaction: the slot refuses an attempt when it already has four, when the attempt would start outside the hour after the slot, or while another attempt holds the lease. An attempt holds the lease from its start until it records its status, for at most 15 minutes (`ATTEMPT_LEASE_MS`). The owner chose this lease in triage.

## Considered options

- **A process lock such as `flock`.** It stops a second process on the same host only, and the database rule would still rest on how the job is started. It may come with the deploy (#23) as an extra guard; the database rule holds without it.
- **A lease with no timeout.** A job killed mid-attempt leaves its Fetch Run without a status, and the slot would stay blocked for good.
- **A lease column or table.** The Fetch Run row already marks a running attempt (no status) and records when it started, so the lease needs no new schema and no migration.

## Consequences

- 15 minutes must stay longer than the longest real attempt: 252 requests at 10 a second (about 25 s), at most 5 waits on 429 of at most a minute, and HTTP time. The WeatherAPI client sets no request timeout, so a request that hangs for over 15 minutes would let a second attempt start beside the first.
- A Fetch Run left without a status counts toward the four attempts. A job killed twice in one slot leaves the slot two attempts.
- A job turned away logs one line that says why and exits 0.
