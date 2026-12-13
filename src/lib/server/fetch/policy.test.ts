import { describe, expect, it } from 'vitest';
import {
	attemptStatus,
	nextAttemptAt,
	nextPointStep,
	requestDelayMs,
	retryAfterMs,
	type PointAnswer
} from './policy.ts';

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
		['stores a forecast', { kind: 'forecast', hours: [] }, 0, { kind: 'store' }],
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

describe('retryAfterMs', () => {
	it('reads whole seconds and nothing else', () => {
		expect(retryAfterMs('2')).toBe(2000);
		expect(retryAfterMs(' 10 ')).toBe(10_000);
		expect(retryAfterMs(null)).toBeNull();
		expect(retryAfterMs('soon')).toBeNull();
		expect(retryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull();
	});
});
