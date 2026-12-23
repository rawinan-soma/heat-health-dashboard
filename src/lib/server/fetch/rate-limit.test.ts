import { describe, expect, it } from 'vitest';
import { steppedClock } from '../clock.ts';
import { createRateLimiter } from './rate-limit.ts';
import { TMD_RATE_LIMIT } from './tmd.ts';

const start = new Date('2026-12-16T05:00:00Z');

/** The most arrivals in any window of 60 seconds. One that starts at an arrival is the fullest. */
function busiestMinute(arrivals: number[]): number {
	return Math.max(
		...arrivals.map((from) => arrivals.filter((at) => at >= from && at < from + 60_000).length)
	);
}

/** Sends requests whose arrival at TMD and answer each take as long as `travel` says. */
function sender(travel: (nth: number) => { toArrive: number; toAnswer: number }) {
	const clock = steppedClock(start);
	const limited = createRateLimiter(clock, TMD_RATE_LIMIT);
	const arrivals: number[] = [];
	const send = () =>
		limited(async () => {
			const { toArrive, toAnswer } = travel(arrivals.length);
			await clock.sleep(toArrive);
			arrivals.push(clock.now().getTime());
			await clock.sleep(toAnswer);
		});
	return { clock, arrivals, send };
}

describe('createRateLimiter', () => {
	it.each([
		['immediate', () => ({ toArrive: 0, toAnswer: 0 })],
		['evenly slow', () => ({ toArrive: 100, toAnswer: 200 })],
		[
			'slow to arrive at first, then fast',
			(n: number) => ({ toArrive: n < 60 ? 900 : 5, toAnswer: 5 })
		],
		['a 25 s first request', (n: number) => ({ toArrive: n === 0 ? 25_000 : 5, toAnswer: 5 })],
		['uneven', (n: number) => ({ toArrive: (n * 7919) % 3000, toAnswer: (n * 104_729) % 1500 })]
	])('lets at most 60 requests arrive in any 60 s, %s', async (_, travel) => {
		const { arrivals, send } = sender(travel);
		for (let i = 0; i < 400; i++) await send();
		expect(arrivals).toHaveLength(400);
		expect(busiestMinute(arrivals)).toBeLessThanOrEqual(60);
	});

	it('holds after an idle period, when a burst could join an earlier one', async () => {
		const { clock, arrivals, send } = sender(() => ({ toArrive: 20, toAnswer: 20 }));
		for (const { burst, idleMs } of [
			{ burst: 30, idleMs: 50_000 },
			{ burst: 60, idleMs: 600_000 },
			{ burst: 90, idleMs: 40_000 },
			{ burst: 200, idleMs: 0 }
		]) {
			for (let i = 0; i < burst; i++) await send();
			await clock.sleep(idleMs);
		}
		expect(busiestMinute(arrivals)).toBeLessThanOrEqual(60);
	});

	it('does not hold back the first 60 requests, nor 60 more after an idle minute', async () => {
		const { clock, arrivals, send } = sender(() => ({ toArrive: 0, toAnswer: 0 }));
		for (let i = 0; i < 60; i++) await send();
		expect(clock.now()).toEqual(start);
		await clock.sleep(120_000);
		for (let i = 0; i < 60; i++) await send();
		expect(arrivals.at(-1)).toBe(start.getTime() + 120_000);
	});

	it('finishes the 155 requests of an hourly fetch within 4 minutes', async () => {
		const { clock, send } = sender(() => ({ toArrive: 150, toAnswer: 150 }));
		for (let i = 0; i < 155; i++) await send();
		expect(clock.now().getTime() - start.getTime()).toBeLessThan(4 * 60_000);
	});

	it('holds for requests started at once and for requests that fail', async () => {
		const clock = steppedClock(start);
		const limited = createRateLimiter(clock, TMD_RATE_LIMIT);
		const arrivals: number[] = [];
		const results = await Promise.allSettled(
			Array.from({ length: 130 }, (_, n) =>
				limited(async () => {
					arrivals.push(clock.now().getTime());
					if (n % 2) throw new Error('refused');
					return n;
				})
			)
		);
		expect(results[2]).toEqual({ status: 'fulfilled', value: 2 });
		expect(results[3]).toMatchObject({ status: 'rejected', reason: new Error('refused') });
		expect(arrivals).toHaveLength(130);
		expect(busiestMinute(arrivals)).toBe(60);
	});

	it('sends nothing that could not start before its deadline, and does not wait for it', async () => {
		const clock = steppedClock(start);
		const limited = createRateLimiter(clock, TMD_RATE_LIMIT);
		const at = (ms: number) => new Date(start.getTime() + ms);
		const send = (deadline?: Date) => limited(async () => clock.now(), deadline);
		expect(await send(at(0))).toBe(null);
		for (let i = 0; i < 60; i++) expect(await send(at(1))).toEqual(start);

		expect(await send(at(61_000))).toBe(null);
		expect(clock.now()).toEqual(start);
		expect(await send(at(61_001))).toEqual(at(61_000));
	});

	it('sends nothing when its own wait ends late, past the deadline', async () => {
		const clock = steppedClock(start);
		const limited = createRateLimiter(
			{ now: clock.now, sleep: (ms) => clock.sleep(ms + 5) },
			TMD_RATE_LIMIT
		);
		for (let i = 0; i < 60; i++) await limited(async () => {});
		const send = (ms: number) => limited(async () => 'sent', new Date(start.getTime() + ms));
		expect(await send(61_005)).toBe(null);
		expect(await send(61_011)).toBe('sent');
	});
});
