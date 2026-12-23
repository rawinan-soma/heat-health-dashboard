/** The shared memory between reader-writer.schedules.test.ts and writer-worker.ts. */

/** Index of the turn: 1 while the fetch job may run, 0 while the test runs. */
export const TURN = 0;
/** Index of what the fetch job did last (a WriterState). */
export const STATE = 1;

// A plain object, not an enum: Node runs the worker's TypeScript by stripping types, without enums.
export const WriterState = { ready: 1, committed: 2, done: 3, failed: 4 } as const;
export type WriterState = (typeof WriterState)[keyof typeof WriterState];

/** What one attempt answers: every Point, every other Point, or none. */
export type AttemptPlan = 'all' | 'half' | 'none';

export type WriterJob = {
	path: string;
	slot: number;
	startsAt: number;
	/** The plan of each attempt the job makes. */
	attempts: AttemptPlan[];
	/** The job to run: TMD's or WeatherAPI's. */
	provider: 'tmd' | 'weatherapi';
	control: SharedArrayBuffer;
};
