import type { Clock } from '../clock.ts';

/** TMD allows each account 60 requests a minute, range checks included. */
export const MAX_REQUESTS_PER_MINUTE = 60;
/** The minute, plus 1 s in case TMD's counter keeps whole seconds or its clock runs slower than ours. */
const WINDOW_MS = 61 * 1000;

/** Runs a request once the rate limit allows it, and passes its result or error on. */
export type RateLimiter = <T>(request: () => Promise<T>) => Promise<T>;

/**
 * Holds requests back so that TMD receives at most 60 of them in any 60 seconds. Requests run one at
 * a time, in the order they came. It knows only its own requests: another process on the same
 * account has a limiter of its own.
 *
 * Each request counts from when it ended, not from when it was sent. A request reaches TMD at an
 * unknown moment in between, so counting from the send would let a slow 1st request and a fast 61st
 * arrive less than a minute apart. Counting from the end holds however long either one travels.
 */
export function createRateLimiter(clock: Clock): RateLimiter {
	const ended: number[] = [];
	let previous: Promise<unknown> = Promise.resolve();
	return (request) => {
		const run = previous.then(async () => {
			if (ended.length === MAX_REQUESTS_PER_MINUTE) {
				const freeAt = ended.shift()! + WINDOW_MS;
				await clock.sleep(Math.max(0, freeAt - clock.now().getTime()));
			}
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
