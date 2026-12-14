import { describe, expect, it } from 'vitest';
import {
	attemptStatus,
	mayStartAttempt,
	nextAttemptAt,
	nextPointStep,
	nextAttempt,
	requestDelayMs
} from './policy.ts';
import type { PointAnswer } from './weatherapi.ts';

const MINUTE = 60 * 1000;
const slot = new Date('2026-12-13T11:00:00Z');
const at = (minutes: number) => new Date(slot.getTime() + minutes * MINUTE);

describe('nextPointStep', () => {
	const rateLimited = (retryAfterMs: number | null): PointAnswer => ({
		kind: 'rate-limited',
		retryAfterMs,
		message: 'HTTP 429 code 2012'
	});

	it.each<[string, PointAnswer, number, ReturnType<typeof nextPointStep>]>([
		['stores the hours', { kind: 'hours', hours: [] }, 0, { kind: 'store' }],
		[
			'fails the Point on any other error',
			{ kind: 'failed', message: 'x' },
			0,
			{ kind: 'fail-point' }
		],
		[
			'stops the attempt on quota',
			{ kind: 'quota-exceeded', message: 'x' },
			0,
			{ kind: 'stop-attempt', stop: 'quota' }
		],
		['waits Retry-After on 429', rateLimited(2000), 0, { kind: 'wait-and-ask-again', ms: 2000 }],
		[
			'waits a second on 429 without Retry-After',
			rateLimited(null),
			2,
			{ kind: 'wait-and-ask-again', ms: 1000 }
		],
		[
			'stops the attempt after five waits in all',
			rateLimited(1000),
			5,
			{ kind: 'stop-attempt', stop: 'rate-limit' }
		],
		[
			'stops the attempt rather than wait over a minute',
			rateLimited(61_000),
			0,
			{ kind: 'stop-attempt', stop: 'rate-limit' }
		]
	])('%s', (_, answer, waits, step) => {
		expect(nextPointStep(answer, waits)).toEqual(step);
	});
});

describe('requestDelayMs', () => {
	it('keeps requests 100 ms apart', () => {
		expect(requestDelayMs(null, at(0))).toBe(0);
		expect(requestDelayMs(at(0), new Date(at(0).getTime() + 30))).toBe(70);
		expect(requestDelayMs(at(0), new Date(at(0).getTime() + 250))).toBe(0);
	});
});

describe('attemptStatus', () => {
	it.each([
		[126, null, 'ok'],
		[125, null, 'partial'],
		[0, null, 'failed'],
		[126, 'quota', 'failed'],
		[40, 'quota', 'failed'],
		[40, 'rate-limit', 'partial'],
		[0, 'rate-limit', 'failed']
	] as const)('%i Points, stopped by %s: %s', (setPoints, stoppedBy, status) => {
		expect(attemptStatus({ setPoints, totalPoints: 126, stoppedBy })).toBe(status);
	});
});

describe('nextAttemptAt', () => {
	const last = {
		slot,
		attempt: 1,
		status: 'partial' as const,
		stoppedBy: null as 'quota' | 'rate-limit' | null,
		finishedAt: at(1)
	};

	it('retries 15 minutes after the attempt ended', () => {
		expect(nextAttemptAt(last)).toEqual(at(16));
	});

	it('stops when the set is complete, the quota stopped it, or four attempts ran', () => {
		expect(nextAttemptAt({ ...last, status: 'ok' })).toBeNull();
		expect(nextAttemptAt({ ...last, status: 'failed', stoppedBy: 'quota' })).toBeNull();
		expect(nextAttemptAt({ ...last, attempt: 4 })).toBeNull();
	});

	it('retries a failed attempt and one the rate limit stopped', () => {
		expect(nextAttemptAt({ ...last, status: 'failed' })).toEqual(at(16));
		expect(nextAttemptAt({ ...last, stoppedBy: 'rate-limit' })).toEqual(at(16));
	});

	it('starts no attempt an hour or more after the slot', () => {
		expect(nextAttemptAt({ ...last, attempt: 3, finishedAt: at(44) })).toEqual(at(59));
		expect(nextAttemptAt({ ...last, attempt: 3, finishedAt: at(45) })).toBeNull();
		expect(nextAttemptAt({ ...last, finishedAt: at(6 * 60) })).toBeNull();
	});
});

describe('mayStartAttempt', () => {
	it('allows attempts 1 to 4 from the slot until an hour after it', () => {
		expect(mayStartAttempt({ slot, attempt: 1, at: at(0) })).toBe(true);
		expect(mayStartAttempt({ slot, attempt: 4, at: at(59) })).toBe(true);
	});

	it('allows no fifth attempt, and none an hour or more after the slot or before it', () => {
		expect(mayStartAttempt({ slot, attempt: 5, at: at(10) })).toBe(false);
		expect(mayStartAttempt({ slot, attempt: 1, at: at(60) })).toBe(false);
		expect(mayStartAttempt({ slot, attempt: 1, at: at(90) })).toBe(false);
		expect(mayStartAttempt({ slot, attempt: 1, at: at(-1) })).toBe(false);
	});
});

describe('nextAttempt', () => {
	const done = (attempt: number, minutes: number) => ({
		attempt,
		startedAt: at(minutes),
		finished: true
	});
	const unfinished = (attempt: number, minutes: number) => ({
		...done(attempt, minutes),
		finished: false
	});

	it('numbers the next attempt when every earlier one finished', () => {
		expect(nextAttempt(slot, [], at(0))).toEqual({ attempt: 1 });
		expect(nextAttempt(slot, [done(1, 0), done(2, 15)], at(30))).toEqual({ attempt: 3 });
	});

	it('turns an attempt away while another started less than 15 minutes before and has not finished', () => {
		expect(nextAttempt(slot, [done(1, 0), unfinished(2, 15)], at(29.99))).toEqual({
			refused: 'busy',
			attempt: 2,
			startedAt: at(15)
		});
		expect(nextAttempt(slot, [done(1, 0), unfinished(2, 15)], at(30))).toEqual({ attempt: 3 });
	});

	it('counts an unfinished attempt toward the four, and refuses outside the hour', () => {
		const four = [unfinished(1, 0), done(2, 15), done(3, 30), done(4, 45)];
		expect(nextAttempt(slot, four, at(50))).toEqual({ refused: 'no-attempt-left' });
		expect(nextAttempt(slot, [], at(60))).toEqual({ refused: 'outside-window' });
		expect(nextAttempt(slot, [], at(-1))).toEqual({ refused: 'outside-window' });
	});
});
