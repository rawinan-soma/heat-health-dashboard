/**
 * A stateless explorer: it runs a scenario again and again, and each run takes a different path
 * through the scenario's choices, until every path has run. A scenario calls `choose` with the
 * labels of its options wherever more than one thing could happen next (which process goes, what
 * WeatherAPI answers, when a request comes). A path is the list of options taken, so a failing
 * run is reported as that list, in the scenario's own words.
 */

/** Picks one of `options` and returns its index. One option is taken without a choice. */
export type Choose = (options: readonly string[]) => number;

export type Scenario = (choose: Choose) => void | Promise<void>;

export type Exploration = {
	runs: number;
	/** The shortest failing path, when `collect` asked to keep going after a failure. */
	shortest: { path: string[]; error: unknown } | null;
	failures: number;
};

class ScheduleFailure extends Error {}

/**
 * Runs `scenario` on every path. It throws on the first failing run, with the path, unless
 * `collect` is set: then it runs every path and returns the shortest failing one.
 */
export async function explore(
	scenario: Scenario,
	options: { collect?: boolean; maxRuns?: number } = {}
): Promise<Exploration> {
	const { collect = false, maxRuns = 200_000 } = options;
	const stack: { taken: number; count: number }[] = [];
	let runs = 0;
	let failures = 0;
	let shortest: Exploration['shortest'] = null;
	for (;;) {
		if (runs >= maxRuns) throw new Error(`more than ${maxRuns} paths: shrink the scenario`);
		runs++;
		let depth = 0;
		const path: string[] = [];
		const choose: Choose = (labels) => {
			if (labels.length === 0) throw new Error('a choice needs at least one option');
			if (depth === stack.length) stack.push({ taken: 0, count: labels.length });
			const frame = stack[depth++];
			if (frame.count !== labels.length) {
				throw new Error(
					`the scenario is not deterministic: ${labels.length} options at step ${depth}`
				);
			}
			if (labels.length > 1) path.push(labels[frame.taken]);
			return frame.taken;
		};
		try {
			await scenario(choose);
		} catch (error) {
			failures++;
			if (!collect) throw new ScheduleFailure(describe(path, error), { cause: error });
			if (!shortest || path.length < shortest.path.length) shortest = { path, error };
		}
		stack.length = depth;
		while (stack.length && stack.at(-1)!.taken + 1 >= stack.at(-1)!.count) stack.pop();
		if (stack.length === 0) return { runs, shortest, failures };
		stack.at(-1)!.taken++;
	}
}

export function describe(path: string[], error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	const steps = path.length ? path.map((step, i) => `  ${i + 1}. ${step}`).join('\n') : '  (none)';
	return `${message}\npath:\n${steps}`;
}
