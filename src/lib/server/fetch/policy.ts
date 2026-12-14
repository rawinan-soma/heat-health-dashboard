import type { FetchRunStatus } from '../db/schema.ts';
import type { PointAnswer } from './weatherapi.ts';

/**
 * The fetch job's decisions, as pure functions of small explicit state: which step follows an
 * answer from WeatherAPI, how long to wait before the next request, what an attempt records, and
 * whether another attempt follows. The job in run-fetch.ts does the I/O around them.
 */

/** A Scheduled Slot has at most four attempts: the first and three retries. */
export const MAX_ATTEMPTS = 4;
/** A retry starts this long after the previous attempt ended. */
export const RETRY_INTERVAL_MS = 15 * 60 * 1000;
/** Every attempt of a slot starts within the hour after the slot. */
export const RETRY_WINDOW_MS = 60 * 60 * 1000;
/**
 * A slot runs one attempt at a time: an attempt that has not recorded its result holds the slot
 * this long after it started, so a second job on the slot (the timer's and a manual run) neither
 * starts an attempt nor calls WeatherAPI meanwhile. It must outlast the longest real attempt,
 * which ATTEMPT_DEADLINE_MS and REQUEST_TIMEOUT_MS bound to 11.5 min; `fetch_run` keeps whole
 * seconds, so a lease read back from it ends up to 999 ms early. An unfinished attempt older than
 * this counts as crashed (its
 * container was killed, say), so the next attempt may start; it still counts toward MAX_ATTEMPTS.
 * The owner chose this lease in #34.
 */
export const ATTEMPT_LEASE_MS = 15 * 60 * 1000;
/**
 * A WeatherAPI request that has not answered in this long fails like any other failed request, so
 * a hanging connection cannot hold the attempt past its lease.
 */
export const REQUEST_TIMEOUT_MS = 30 * 1000;
/**
 * An attempt asks nothing more this long after it started and leaves the rest to the next
 * attempt. A healthy attempt takes about 25 s plus at most 5 min of waits on 429, so this never
 * cuts one short. With the request under way (REQUEST_TIMEOUT_MS) and one 429 wait
 * (MAX_RETRY_AFTER_MS) after it, an attempt ends within 11.5 min of its start, inside
 * ATTEMPT_LEASE_MS.
 */
export const ATTEMPT_DEADLINE_MS = 10 * 60 * 1000;
/** WeatherAPI allows 10 requests a second per account. */
export const MIN_REQUEST_INTERVAL_MS = 100;
/**
 * The ticket says to wait as Retry-After says; these bounds are ours. The rate limit is per
 * account, so 429 is about the attempt, not one Point: an attempt waits on 429 at most this many
 * times in all, then stops and leaves the rest to the next attempt. Without a bound, an attempt
 * under a lasting limit could wait for hours, past the slot's hour.
 */
export const MAX_RATE_LIMIT_WAITS = 5;
/** A Retry-After longer than this stops the attempt (for the next one) instead of holding the job. */
export const MAX_RETRY_AFTER_MS = 60 * 1000;
/**
 * The wait after a 429 whose Retry-After is missing or is not whole seconds (an HTTP-date, say).
 * Which form WeatherAPI sends is not verified against the real API: its docs only name the header.
 */
export const DEFAULT_RETRY_AFTER_MS = 1000;

/**
 * Why an attempt stopped before it asked for every pending Point. A quota stop ends the slot: the
 * quota resets only on the 1st of the month. A rate-limit or deadline stop leaves the slot to its
 * retries.
 */
export type AttemptStop = 'quota' | 'rate-limit' | 'deadline';

export type PointStep =
	| { kind: 'store' }
	| { kind: 'wait-and-ask-again'; ms: number }
	| { kind: 'fail-point' }
	| { kind: 'stop-attempt'; stop: AttemptStop };

/** The step after an answer, in an attempt that has already waited `rateLimitWaits` times on 429. */
export function nextPointStep(answer: PointAnswer, rateLimitWaits: number): PointStep {
	switch (answer.kind) {
		case 'hours':
			return { kind: 'store' };
		case 'quota-exceeded':
			return { kind: 'stop-attempt', stop: 'quota' };
		case 'failed':
			return { kind: 'fail-point' };
		case 'rate-limited': {
			const ms = answer.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS;
			if (rateLimitWaits >= MAX_RATE_LIMIT_WAITS || ms > MAX_RETRY_AFTER_MS) {
				return { kind: 'stop-attempt', stop: 'rate-limit' };
			}
			return { kind: 'wait-and-ask-again', ms };
		}
	}
}

/** How long to wait before a request so that requests start at most 10 a second. */
export function requestDelayMs(lastRequestAt: Date | null, now: Date): number {
	if (lastRequestAt === null) return 0;
	return Math.max(0, lastRequestAt.getTime() + MIN_REQUEST_INTERVAL_MS - now.getTime());
}

/**
 * An attempt's status describes the slot's Forecast Set after it: ok when every Point is in the
 * set, failed when none is, partial otherwise. An attempt the quota stopped is failed whatever the
 * set holds; run-fetch.ts passes only a stop in the forecast requests, since history does not
 * change the status.
 */
export function attemptStatus(outcome: {
	setPoints: number;
	totalPoints: number;
	stoppedBy: AttemptStop | null;
}): FetchRunStatus {
	if (outcome.stoppedBy === 'quota') return 'failed';
	if (outcome.setPoints === outcome.totalPoints) return 'ok';
	return outcome.setPoints === 0 ? 'failed' : 'partial';
}

/**
 * Whether attempt number `attempt` of the slot may start at `at`: a slot has at most four
 * attempts, and each starts within the hour after the slot. This holds for the first attempt of a
 * job too, so a run started late or again (a manual run at 07:30 for the 06:00 slot, a restart)
 * calls nothing.
 */
export function mayStartAttempt(next: { slot: Date; attempt: number; at: Date }): boolean {
	const sinceSlot = next.at.getTime() - next.slot.getTime();
	return next.attempt <= MAX_ATTEMPTS && sinceSlot >= 0 && sinceSlot < RETRY_WINDOW_MS;
}

/** An attempt of a slot as the `fetch_run` table holds it: unfinished until it records a status. */
export type SlotAttempt = { attempt: number; startedAt: Date; finished: boolean };

export type AttemptRefusal =
	| { refused: 'outside-window' }
	| { refused: 'no-attempt-left' }
	| { refused: 'busy'; attempt: number; startedAt: Date };

/**
 * The number of the slot's next attempt, given every attempt the slot has had, or why it may not
 * start at `at`: it must be one of the four (an unfinished attempt counts too), start within the
 * hour after the slot (see mayStartAttempt), and find no other attempt holding the lease.
 */
export function nextAttempt(
	slot: Date,
	attempts: readonly SlotAttempt[],
	at: Date
): { attempt: number } | AttemptRefusal {
	const attempt = attempts.length + 1;
	if (!mayStartAttempt({ slot, attempt, at })) {
		return { refused: attempt > MAX_ATTEMPTS ? 'no-attempt-left' : 'outside-window' };
	}
	const running = attempts.find((a) => !a.finished && holdsLease(a.startedAt, at));
	if (running) return { refused: 'busy', attempt: running.attempt, startedAt: running.startedAt };
	return { attempt };
}

/**
 * Whether an unfinished attempt that started at `startedAt` still holds its slot at `at`.
 * `fetch_run` keeps whole seconds, so a lease read back from it ends up to 999 ms early.
 */
function holdsLease(startedAt: Date, at: Date): boolean {
	return at.getTime() - startedAt.getTime() < ATTEMPT_LEASE_MS;
}

/**
 * When the next attempt of the slot starts, or null when the slot is done: its set is complete,
 * the quota stopped it, or the next attempt may not start (see mayStartAttempt). It reads only
 * the job's own last attempt; the attempt it times still has to pass nextAttempt when it starts.
 */
export function nextAttemptAt(last: {
	slot: Date;
	attempt: number;
	status: FetchRunStatus;
	stoppedBy: AttemptStop | null;
	finishedAt: Date;
}): Date | null {
	if (last.status === 'ok' || last.stoppedBy === 'quota') return null;
	const at = new Date(last.finishedAt.getTime() + RETRY_INTERVAL_MS);
	return mayStartAttempt({ slot: last.slot, attempt: last.attempt + 1, at }) ? at : null;
}
