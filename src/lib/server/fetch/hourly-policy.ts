import type { FetchRunStatus } from '../db/schema.ts';
import type { RequestProblem } from './request.ts';

/**
 * The hourly fetch job's decisions, as pure functions: what follows a request with no answer,
 * whether a Scheduled Slot lets an attempt start, in which order it asks for the Points, and when
 * the next one comes. hourly-fetch.ts does the I/O around them.
 *
 * Times from the start of an attempt, at the slowest:
 *
 *   10:00  the last instant before which a request may start (ATTEMPT_DEADLINE_MS)
 *   10:30  that request has answered or timed out (REQUEST_TIMEOUT_MS)
 *   10:35  the results are stored, after a wait for SQLite's write lock (its busy_timeout, 5 s)
 *   12:00  the lease ends (ATTEMPT_LEASE_MS)
 *
 * An attempt that starts at minute 48 therefore ends by 58:35, and no attempt holds a lease or
 * stores anything once the next slot has begun. Two attempts, whoever runs them, never have requests
 * less than 61 seconds apart, so each process can keep TMD's 60 requests a minute on its own.
 */

/** A Scheduled Slot has at most three attempts: the first and two retries. */
export const MAX_ATTEMPTS = 3;
/** An attempt starts this long after the previous attempt of the slot ended, whichever job ran it. */
export const RETRY_INTERVAL_MS = 5 * 60 * 1000;
/** The latest start of an attempt after its slot. Exactly minute 48 may still start. */
export const LAST_START_MS = 48 * 60 * 1000;
/**
 * An attempt sends no request from this long after its start, and leaves the rest to the next
 * attempt. A healthy one takes about 2.6 minutes for its 155 requests.
 */
export const ATTEMPT_DEADLINE_MS = 10 * 60 * 1000;
/** A TMD request that has not answered in this long fails. */
export const REQUEST_TIMEOUT_MS = 30 * 1000;
/**
 * An attempt without a result holds the slot this long after it started (ADR 0002). After that it
 * counts as killed: another may start, and it may no longer store anything itself.
 */
export const ATTEMPT_LEASE_MS = 12 * 60 * 1000;
/** An attempt waits on HTTP 429 at most this many times in all: the limit is the account's. */
export const MAX_RATE_LIMIT_WAITS = 5;
/** The wait after a 429 whose Retry-After is missing or an HTTP-date: TMD's limit counts a minute. */
export const DEFAULT_RETRY_AFTER_MS = 60 * 1000;

/**
 * Each slot starts this many Points after the slot before, and the attempts of a slot a third of the
 * list apart. The slowest attempt gets 10 Points, so three slots close the gaps between its attempts.
 */
const SLOT_STEP = 10;

/** Why an attempt stopped before it had asked for every missing Point. */
export type AttemptStop = 'unauthorized' | 'rate-limit' | 'deadline';

export type ProblemStep =
	| { kind: 'wait-and-ask-again'; ms: number }
	/** The Point has failed. `stop` ends the whole attempt too. */
	| { kind: 'give-up'; stop: AttemptStop | null };

/** The step after a problem at `at`, in an attempt that has waited `waits` times on 429. */
export function stepAfterProblem(
	problem: RequestProblem,
	{ waits, at, deadline }: { waits: number; at: Date; deadline: Date }
): ProblemStep {
	switch (problem.kind) {
		case 'failed':
			return { kind: 'give-up', stop: null };
		case 'unauthorized':
			return { kind: 'give-up', stop: 'unauthorized' };
		case 'not-sent':
			return { kind: 'give-up', stop: 'deadline' };
		case 'rate-limited': {
			const ms = problem.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS;
			return waits < MAX_RATE_LIMIT_WAITS && at.getTime() + ms < deadline.getTime()
				? { kind: 'wait-and-ask-again', ms }
				: { kind: 'give-up', stop: 'rate-limit' };
		}
	}
}

/** The status describes the slot after the attempt, not what the attempt itself fetched. */
export function slotStatus(slotPoints: number, totalPoints: number): FetchRunStatus {
	if (slotPoints === totalPoints) return 'ok';
	return slotPoints === 0 ? 'failed' : 'partial';
}

/** An attempt as its Fetch Run holds it. No `finishedAt` means it is running or was killed. */
export type SlotAttempt = {
	attempt: number;
	startedAt: Date;
	finishedAt: Date | null;
	status: FetchRunStatus | null;
};

export type AttemptRefusal =
	| { refused: 'complete' }
	| { refused: 'no-attempt-left' }
	| { refused: 'outside-window' }
	| { refused: 'busy'; attempt: number; startedAt: Date }
	| { refused: 'too-soon'; attempt: number; mayStartAt: Date };

/** The number of the slot's next attempt, given every attempt it has had, or why none may start. */
export function nextAttempt(
	slot: Date,
	attempts: readonly SlotAttempt[],
	at: Date
): { attempt: number } | AttemptRefusal {
	if (attempts.some((a) => a.status === 'ok')) return { refused: 'complete' };
	if (attempts.length >= MAX_ATTEMPTS) return { refused: 'no-attempt-left' };
	for (const { attempt, startedAt, finishedAt } of attempts) {
		if (finishedAt === null && holdsLease(startedAt, at)) {
			return { refused: 'busy', attempt, startedAt };
		}
	}
	if (!isInWindow(slot, at)) return { refused: 'outside-window' };
	for (const { attempt, finishedAt } of attempts) {
		const mayStartAt = finishedAt && afterInterval(finishedAt);
		if (mayStartAt && at < mayStartAt) {
			return isInWindow(slot, mayStartAt)
				? { refused: 'too-soon', attempt, mayStartAt }
				: { refused: 'outside-window' };
		}
	}
	return { attempt: attempts.length + 1 };
}

const afterInterval = (finishedAt: Date) => new Date(finishedAt.getTime() + RETRY_INTERVAL_MS);

function isInWindow(slot: Date, at: Date): boolean {
	const sinceSlot = at.getTime() - slot.getTime();
	return sinceSlot >= 0 && sinceSlot <= LAST_START_MS;
}

/** Whether an attempt that has recorded no result still owns its slot, and may store one. */
export function holdsLease(startedAt: Date, at: Date): boolean {
	return at.getTime() - startedAt.getTime() < ATTEMPT_LEASE_MS;
}

/**
 * The order in which an attempt goes through the Points: the list from a start that moves with the
 * slot and the attempt. An attempt that meets 20 Points that hang, or a TMD that takes 12 s for each
 * request, reaches its deadline with Points left, and from one fixed start those would be the same
 * ones every hour until they expire. Starting with the oldest fetch would not help: Points that
 * always hang would stay first. hourly-order.schedules.test.ts shows how long a Point can wait.
 */
export function inAttemptOrder<T>(points: readonly T[], slot: Date, attempt: number): T[] {
	const start =
		(hoursSinceEpoch(slot) * SLOT_STEP + (attempt - 1) * Math.round(points.length / MAX_ATTEMPTS)) %
		points.length;
	return [...points.slice(start), ...points.slice(0, start)];
}

const hoursSinceEpoch = (slot: Date) => Math.floor(slot.getTime() / (60 * 60 * 1000));

/**
 * When the job that ran `last` tries again, or null when it is done. The slot still decides at that
 * time, since another job may have made an attempt meanwhile.
 */
export function retryAt(
	slot: Date,
	last: {
		attempt: number;
		status: FetchRunStatus;
		stoppedBy: AttemptStop | null;
		finishedAt: Date;
	}
): Date | null {
	if (last.status === 'ok' || last.stoppedBy === 'unauthorized') return null;
	const at = afterInterval(last.finishedAt);
	return last.attempt < MAX_ATTEMPTS && isInWindow(slot, at) ? at : null;
}
