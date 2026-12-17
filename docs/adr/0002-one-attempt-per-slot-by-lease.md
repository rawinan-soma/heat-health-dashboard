# One attempt per Scheduled Slot, held by a lease on the unfinished Fetch Run

The systemd timer's fetch job and a manual `docker compose run --rm fetch` can run the same Scheduled Slot at once. Each job checked the cap on attempts against its own count, so together they could make one attempt too many, and two attempts running at once asked the provider for the same Points (#34). The fetch job now checks and records each attempt in one write transaction. The slot refuses an attempt when it already has every Point or three attempts, when the attempt would start later than minute 48 after the slot, when less than five minutes have passed since an attempt of the slot ended, or while another attempt holds the lease. An attempt holds the lease from its start until it records its status, for at most 12 minutes (`ATTEMPT_LEASE_MS`). The owner chose this lease in triage.

The numbers are those of the hourly TMD fetch (#64, ADR 0006). The fetch at 06:00 and 18:00 had four attempts, a start at any time in the hour after the slot, and a lease of 15 minutes.

## Considered options

- **A process lock such as `flock`.** It stops a second process on the same host only, and the database rule would still rest on how the job is started. It may come with the deploy (#23) as an extra guard; the database rule holds without it.
- **A lease with no timeout.** A job killed mid-attempt leaves its Fetch Run without a status, and the slot would stay blocked for good.
- **A lease column or table.** The Fetch Run row already marks a running attempt (no status) and records when it started, so the lease needs no column of its own.

## Consequences

- 12 minutes must stay longer than the longest real attempt. A healthy attempt takes about 2.6 minutes for its 155 requests at 60 a minute. Two bounds keep a slow one inside the lease, as the owner asked on PR #39. A request that has not answered in 30 s (`REQUEST_TIMEOUT_MS`) fails. An attempt sends nothing more 10 minutes after it started (`ATTEMPT_DEADLINE_MS`) and leaves the rest to the next attempt; a wait on HTTP 429 that would pass that deadline ends the attempt. With the request under way and a wait of at most 5 s for SQLite's write lock, an attempt ends within 10 minutes and 35 seconds. The times are kept in milliseconds, so the lease holds to the instant.
- No attempt starts after minute 48, so the slowest one ends by minute 58:35, before the next slot. Two slots never fetch at once, and each process can keep TMD's 60 requests a minute on its own.
- An attempt that outlives its lease, as when its machine was suspended, stores nothing and the job ends with an error, because a newer attempt may have stored newer values.
- A Fetch Run left without a status counts toward the three attempts. A job killed twice in one slot leaves the slot one attempt.
- A job turned away logs one line that says why. It exits 0 when it made no attempt, when its last attempt left the slot with at least one Point, or when another job has made a later attempt. Otherwise the timer's job would report a failure while a manual job's attempt can still complete the slot. The owner chose this on PR #39.
- A job whose own last attempt failed exits 1 when no other job has made a later attempt: either that attempt was the slot's third, or the retry came after minute 48, too late to start (`jobFailed`). Nobody else would report that failure. The owner decided on 2026-12-17 that the second case is a failure too ([#68](https://github.com/rawinan-soma/heat-health-dashboard/issues/68#issuecomment-7788064829)).
- A job whose token TMD refuses (HTTP 401) exits 1 whatever the slot has, and does not retry, because every other request would fail too (#64).
