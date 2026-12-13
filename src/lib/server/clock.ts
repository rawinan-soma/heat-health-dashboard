export type Clock = {
	now: () => Date;
	/** Resolves after `ms` milliseconds of this clock's time. */
	sleep: (ms: number) => Promise<void>;
};

/**
 * The clock the web server and the fetch entry run on. Setting FIXED_NOW (an ISO time) stops it at
 * that instant, so an e2e run sees the same Asia/Bangkok day from the fetch to the last page
 * request whenever it starts. On a stopped clock `sleep` moves the clock forward and returns at
 * once, so the fetch job's retries and request pacing run in no real time. Production leaves
 * FIXED_NOW unset.
 */
export function clockFromEnv(env: Record<string, string | undefined> = process.env): Clock {
	const fixed = env.FIXED_NOW;
	if (!fixed) {
		return {
			now: () => new Date(),
			sleep: (ms) => new Promise((done) => setTimeout(done, ms))
		};
	}
	const instant = new Date(fixed);
	if (Number.isNaN(instant.getTime())) throw new Error(`FIXED_NOW is not a time: ${fixed}`);
	return steppedClock(instant);
}

/** A clock that stands still until `sleep` moves it forward. */
export function steppedClock(start: Date): Clock {
	let time = start.getTime();
	return {
		now: () => new Date(time),
		sleep: async (ms) => {
			time += Math.max(0, ms);
		}
	};
}
