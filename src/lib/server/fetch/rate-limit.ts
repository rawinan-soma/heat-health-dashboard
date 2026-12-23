import type { Clock } from '../clock.ts';

/** At most `requests` in any window of `windowMs`. */
export type RateLimit = { requests: number; windowMs: number };

/**
 * Runs a request once the rate limit allows it, and passes its result or error on. A request that
 * could not start before `deadline` is never sent: the result is null, without the wait.
 */
export type RateLimiter = <T>(request: () => Promise<T>, deadline?: Date) => Promise<T | null>;

/**
 * Holds requests back so that the provider receives no more of them than `limit` allows. Requests
 * run one at a time, in the order they came. It knows only its own requests: another process on the
 * same account has a limiter of its own.
 *
 * Each request counts from when it ended, not from when it was sent. A request reaches the provider
 * at an unknown moment in between, so counting from the send would let a slow request and a later,
 * fast one arrive closer together than the window. Counting from the end holds however long either
 * one travels.
 */
export function createRateLimiter(clock: Clock, limit: RateLimit): RateLimiter {
	const ended: number[] = [];
	let previous: Promise<unknown> = Promise.resolve();
	return (request, deadline) => {
		const run = previous.then(async () => {
			const lastStart = deadline?.getTime() ?? Infinity;
			if (ended.length === limit.requests) {
				const freeAt = ended[0] + limit.windowMs;
				if (freeAt >= lastStart) return null;
				await clock.sleep(Math.max(0, freeAt - clock.now().getTime()));
			}
			if (clock.now().getTime() >= lastStart) return null;
			if (ended.length === limit.requests) ended.shift();
			try {
				return await request();
			} finally {
				ended.push(clock.now().getTime());
			}
		});
		previous = run.catch(() => {});
		return run;
	};
}
